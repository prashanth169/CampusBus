const jwt = require('jsonwebtoken');
const { JWT_SECRET } = require('../middleware/auth');
const Bus = require('../models/Bus');
const Trip = require('../models/Trip');
const Driver = require('../models/Driver');
const BusLocation = require('../models/BusLocation');
const { determineNextStop, headingToDirection } = require('../services/geoService');

module.exports = function initializeSockets(io) {
  io.use((socket, next) => {
    const token = socket.handshake.auth?.token || socket.handshake.query?.token;
    if (token) {
      try {
        const decoded = jwt.verify(token, JWT_SECRET);
        socket.user = decoded;
      } catch (err) {
        socket.user = null;
      }
    }
    next();
  });

  io.on('connection', (socket) => {
    if (socket.user) {
      socket.join(`user_${socket.user.id}`);
      if (socket.user.role) {
        socket.join(`role_${socket.user.role}`);
      }
    }

    // Join bus room for tracking
    socket.on('join_bus', async (busId) => {
      if (!busId) return;

      try {
        const isStudent = !socket.user || socket.user.role === 'student';
        const bus = await Bus.findById(busId)
          .populate({
            path: 'assignedDriver',
            populate: { path: 'user', select: isStudent ? 'fullName' : 'fullName mobileNumber' },
          })
          .populate({
            path: 'assignedRoute',
            populate: { path: 'stops.stop' },
          });

        if (!bus) return;

        if (
          socket.user &&
          ['student', 'driver', 'admin'].includes(socket.user.role) &&
          socket.user.collegeId &&
          bus.collegeId &&
          String(bus.collegeId) !== String(socket.user.collegeId)
        ) {
          socket.emit('socket_error', {
            message: 'Forbidden: You cannot track a bus belonging to another college.',
          });
          return;
        }

        socket.join(`bus_${busId}`);

        const activeTrip = await Trip.findOne({
          bus: bus._id,
          status: { $in: ['in_progress', 'delayed'] },
        }).populate({ path: 'route', populate: { path: 'stops.stop' } });

        socket.emit('bus_current_status', {
          busId: bus._id,
          busNumber: bus.busNumber,
          status: bus.status,
          tripStarted: Boolean(activeTrip),
          deviceStatus: activeTrip ? bus.deviceStatus : 'offline',
          location: activeTrip ? bus.currentLocation : null,
          driver: bus.assignedDriver,
          route: bus.assignedRoute,
          trip: activeTrip,
        });
      } catch (e) {
        console.error('Error fetching bus status on join:', e.message);
      }
    });

    socket.on('leave_bus', (busId) => {
      if (busId) {
        socket.leave(`bus_${busId}`);
      }
    });

    // Driver live continuous GPS stream (strictly authorized drivers / admins only)
    socket.on('driver_location_update', async (data) => {
      try {
        if (!socket.user || !['driver', 'admin', 'superadmin'].includes(socket.user.role)) {
          socket.emit('socket_error', { message: 'Unauthorized: Only assigned drivers can share GPS location.' });
          return;
        }

        const { tripId, busId, latitude, longitude, speed = 0, heading = 0, accuracy = 10 } = data;
        if (!tripId || latitude === undefined || longitude === undefined) return;

        const trip = await Trip.findById(tripId).populate({
          path: 'route',
          populate: { path: 'stops.stop' },
        });

        if (!trip || !['in_progress', 'delayed'].includes(trip.status)) return;

        // Ensure driver owns this trip
        if (socket.user.role === 'driver') {
          const driver = await Driver.findOne({ user: socket.user.id });
          if (!driver || String(driver._id) !== String(trip.driver)) {
            socket.emit('socket_error', { message: 'Unauthorized: You are not assigned to this active trip.' });
            return;
          }
        }

        const timestamp = new Date();

        // 1. Update Bus record
        await Bus.findByIdAndUpdate(busId || trip.bus, {
          currentLocation: {
            latitude: Number(latitude),
            longitude: Number(longitude),
            speed: Number(speed),
            heading: Number(heading),
            updatedAt: timestamp,
          },
          deviceStatus: 'online',
        });

        let nextStop = null;
        let upcomingStops = [];

        if (trip.route?.stops?.length > 0) {
          const sortedStops = trip.route.stops.slice().sort((a, b) => a.order - b.order);
          const isReturn = trip.tripType === 'evening_drop';
          const nextStopInfo = determineNextStop(
            Number(latitude),
            Number(longitude),
            sortedStops,
            Number(speed),
            isReturn && trip.route.returnLegDistances?.length
              ? trip.route.returnLegDistances
              : trip.route.legDistances || [],
            isReturn && trip.route.returnLegDurations?.length
              ? trip.route.returnLegDurations
              : trip.route.legDurations || [],
            {
              direction: isReturn ? 'return' : 'onward',
              roadGeometry:
                isReturn && trip.route.returnRoadGeometry?.length
                  ? trip.route.returnRoadGeometry
                  : trip.route.roadGeometry || [],
            }
          );
          if (nextStopInfo) {
            trip.nextStop = {
              stopId: nextStopInfo.stopId,
              name: nextStopInfo.name,
              etaMinutes: nextStopInfo.etaMinutes,
              distanceMeters: nextStopInfo.distanceMeters,
            };
            trip.currentStopIndex = nextStopInfo.order;
            nextStop = trip.nextStop;
            upcomingStops = nextStopInfo.upcomingStops || [];

            if (nextStopInfo.isApproaching) {
              io.to(`bus_${trip.bus}`).emit('bus_approaching_stop', {
                busId: trip.bus,
                stopName: nextStopInfo.name,
                distanceMeters: nextStopInfo.distanceMeters,
                etaMinutes: nextStopInfo.etaMinutes,
              });
            }
          }
        }

        // Append to polyline history
        trip.polylineHistory.push({
          latitude: Number(latitude),
          longitude: Number(longitude),
          speed: Number(speed),
          heading: Number(heading),
          timestamp,
        });

        await trip.save();

        // Save to BusLocation history
        await BusLocation.create({
          trip: trip._id,
          bus: trip.bus,
          driver: trip.driver,
          latitude: Number(latitude),
          longitude: Number(longitude),
          speed: Number(speed),
          heading: Number(heading),
          accuracy: Number(accuracy),
          timestamp,
        });

        const updatePayload = {
          tripId: trip._id,
          busId: trip.bus,
          latitude: Number(latitude),
          longitude: Number(longitude),
          speed: Number(speed),
          heading: Number(heading),
          direction: headingToDirection(Number(heading)),
          accuracy: Number(accuracy),
          currentStopIndex: trip.currentStopIndex,
          nextStop,
          upcomingStops,
          delayMinutes: trip.delayMinutes,
          status: trip.status,
          timestamp,
        };

        // Broadcast to bus subscribers and admin fleet monitors
        io.to(`bus_${trip.bus}`).emit('bus_location_update', updatePayload);
        io.to('role_admin').emit('fleet_location_update', updatePayload);
      } catch (err) {
        console.error('Error handling driver_location_update event:', err.message);
      }
    });

    socket.on('disconnect', () => {});
  });
};
