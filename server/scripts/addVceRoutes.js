const path = require('path');
const dotenv = require('dotenv');
const mongoose = require('mongoose');

dotenv.config({ path: path.join(__dirname, '../.env') });
dotenv.config({ path: path.join(__dirname, '../../.env') });

const Stop = require('../models/Stop');
const Route = require('../models/Route');
const Bus = require('../models/Bus');
const { calculateRoadRoute } = require('../services/routingService');

const COLLEGE_NAME = 'Vasavi College of Engineering, Ibrahimbagh, Hyderabad';

const DESTINATION_NAME =
  'Vasavi College of Engineering (VCE), Ibrahimbagh, Hyderabad';

// Hyderabad Bus Stop Coordinates
const HYDERABAD_STOPS = {
  'VCE': {
    lat: 17.3806,
    lng: 78.3826,
    area: 'Ibrahimbagh',
    address: 'Vasavi College of Engineering, Hyderabad'
  },

  // BUS 11
  'Radhika Theatre': {
    lat: 17.4793, lng: 78.5698,
    area: 'ECIL',
    address: 'Radhika Theatre, ECIL X Roads, Hyderabad'
  },
  'A.S. Rao Nagar': {
    lat: 17.4761, lng: 78.5612,
    area: 'A.S. Rao Nagar',
    address: 'A.S. Rao Nagar Main Road, Hyderabad'
  },
  'Naredmet X Roads': {
    lat: 17.4795, lng: 78.5453,
    area: 'Neredmet',
    address: 'Neredmet X Roads, Secunderabad'
  },
  'Vinayak Nagar': {
    lat: 17.4743, lng: 78.5382,
    area: 'Neredmet',
    address: 'Vinayak Nagar, Neredmet'
  },
  'Krupa Complex': {
    lat: 17.4685, lng: 78.5356,
    area: 'Safilguda',
    address: 'Krupa Complex, Safilguda'
  },
  'Safilguda': {
    lat: 17.4648, lng: 78.5349,
    area: 'Safilguda',
    address: 'Safilguda X Roads'
  },
  'Anandbagh': {
    lat: 17.4601, lng: 78.5364,
    area: 'Anandbagh',
    address: 'Anandbagh X Roads'
  },
  'Vani Nagar': {
    lat: 17.4562, lng: 78.5352,
    area: 'Malkajgiri',
    address: 'Vani Nagar'
  },
  'Anu Tex': {
    lat: 17.4525, lng: 78.5335,
    area: 'Malkajgiri',
    address: 'Anu Tex, Malkajgiri'
  },
  'Malkajgiri': {
    lat: 17.4486, lng: 78.5305,
    area: 'Malkajgiri',
    address: 'Malkajgiri Bus Stop'
  },
  'Mirzalguda': {
    lat: 17.4436, lng: 78.5262,
    area: 'Mirjalguda',
    address: 'Mirjalguda, Malkajgiri'
  },
  'Lalaguda': {
    lat: 17.4366, lng: 78.5236,
    area: 'Lalaguda',
    address: 'Lalaguda, Secunderabad'
  },
  'Mettiguda': {
    lat: 17.4337, lng: 78.5186,
    area: 'Mettuguda',
    address: 'Mettuguda Metro Station'
  },
  'Rail Nilayam': {
    lat: 17.4342, lng: 78.5082,
    area: 'Secunderabad',
    address: 'Rail Nilayam'
  },
  'Sangeeth': {
    lat: 17.4378, lng: 78.5015,
    area: 'Secunderabad',
    address: 'Sangeeth X Roads'
  },
  'Chilkalguda X Roads': {
    lat: 17.4292, lng: 78.5078,
    area: 'Chilkalguda',
    address: 'Chilkalguda X Roads'
  },
  'Boiguda X Roads': {
    lat: 17.4234, lng: 78.4978,
    area: 'Boiguda',
    address: 'Bhoiguda X Roads'
  },
  'Musheerabad X Roads': {
    lat: 17.4192, lng: 78.4998,
    area: 'Musheerabad',
    address: 'Musheerabad X Roads'
  },
  'Kawadiguda': {
    lat: 17.4165, lng: 78.4875,
    area: 'Kawadiguda',
    address: 'Kavadiguda'
  },
  'Lower Tankbund': {
    lat: 17.4112, lng: 78.4810,
    area: 'Tank Bund',
    address: 'Lower Tank Bund Road'
  },
  'Lakdikapool': {
    lat: 17.4046, lng: 78.4622,
    area: 'Lakdikapul',
    address: 'Lakdikapul Metro Station'
  },
  'Mehdipatnam': {
    lat: 17.3958, lng: 78.4312,
    area: 'Mehdipatnam',
    address: 'Mehdipatnam Bus Stand'
  },

  // BUS 12
  'Autonagar': {
    lat: 17.3292, lng: 78.5795,
    area: 'Vanasthalipuram',
    address: 'Autonagar, Hyderabad'
  },
  'Sushma Theatre': {
    lat: 17.3338, lng: 78.5691,
    area: 'Vanasthalipuram',
    address: 'Sushma Theatre'
  },
  'Panama': {
    lat: 17.3396, lng: 78.5621,
    area: 'Vanasthalipuram',
    address: 'Panama Godown'
  },
  'Chinthalkunta Check Post': {
    lat: 17.3435, lng: 78.5568,
    area: 'LB Nagar',
    address: 'Chinthalkunta Check Post'
  },
  'LB Nagar': {
    lat: 17.3457, lng: 78.5522,
    area: 'LB Nagar',
    address: 'LB Nagar Ring Road Junction'
  },
  'NTR Nagar': {
    lat: 17.3514, lng: 78.5480,
    area: 'LB Nagar',
    address: 'NTR Nagar'
  },
  'Asthalaxmi Temple': {
    lat: 17.3588, lng: 78.5450,
    area: 'Kothapet',
    address: 'Ashtalaxmi Temple'
  },
  'Kothapet Market': {
    lat: 17.3676, lng: 78.5416,
    area: 'Kothapet',
    address: 'Kothapet Fruit Market'
  },
  'Chaitanyapuri': {
    lat: 17.3688, lng: 78.5326,
    area: 'Dilsukhnagar',
    address: 'Chaitanyapuri Metro Station'
  },
  'Dilsukhnagar': {
    lat: 17.3686, lng: 78.5247,
    area: 'Dilsukhnagar',
    address: 'Dilsukhnagar Bus Stand'
  },
  'Malakpet': {
    lat: 17.3724, lng: 78.5008,
    area: 'Malakpet',
    address: 'Malakpet Metro Station'
  },
  'Nalgonda X Roads': {
    lat: 17.3747, lng: 78.4943,
    area: 'Malakpet',
    address: 'Nalgonda X Roads'
  },
  'Chaderghat': {
    lat: 17.3792, lng: 78.4888,
    area: 'Chaderghat',
    address: 'Chaderghat X Roads'
  },
  'Moinza Market': {
    lat: 17.3841, lng: 78.4744,
    area: 'Abids',
    address: 'Moazzam Jahi Market'
  },
  'Abids': {
    lat: 17.3905, lng: 78.4754,
    area: 'Abids',
    address: 'Abids GPO Circle'
  },
  'Nampally': {
    lat: 17.3924, lng: 78.4694,
    area: 'Nampally',
    address: 'Nampally Railway Station'
  },
  'Public Gardens': {
    lat: 17.3992, lng: 78.4666,
    area: 'Nampally',
    address: 'Public Gardens'
  },
};
  // ============================================
// PART 2 – SAFE VCE ROUTE IMPORT
// Does NOT delete existing database records
// ============================================

async function safeImportVCERoutes() {
  console.log('Starting safe VCE route import...');

  const stopDocMap = new Map();

  // 1. Add or update all Hyderabad stops
  for (const [stopName, info] of Object.entries(HYDERABAD_STOPS)) {
    const stop = await Stop.findOneAndUpdate(
      { name: stopName },
      {
        $set: {
          name: stopName,
          area: info.area,
          city: 'Hyderabad, Telangana',
          latitude: info.lat,
          longitude: info.lng,
          address: info.address,
          landmark: info.area,
        },
        $setOnInsert: {
          order: 0,
        },
      },
      {
        upsert: true,
        new: true,
        setDefaultsOnInsert: true,
      }
    );

    stopDocMap.set(stopName, stop);
  }

  console.log(`Processed ${stopDocMap.size} Hyderabad stops.`);

  // 2. Add or update all official VCE routes
  for (const rDef of OFFICIAL_VCE_ROUTES) {
    const missingStops = rDef.stops.filter(
      (name) => !stopDocMap.has(name)
    );

    if (missingStops.length > 0) {
      console.error(
        `Skipping ${rDef.busNumber}. Missing stops:`,
        missingStops
      );
      continue;
    }

    const waypoints = rDef.stops.map(
      (name) => stopDocMap.get(name)
    );

    if (waypoints.length < 2) {
      console.error(`Skipping ${rDef.busNumber}: insufficient stops.`);
      continue;
    }

    // Calculate road route
    const roadCalc = await calculateRoadRoute(waypoints);

    if (!roadCalc.success) {
      console.error(
        `Routing failed for ${rDef.busNumber}:`,
        roadCalc.error
      );
    }

    // Build route stop list
    const routeStopsPayload = waypoints.map((stop, index) => {
      const cumulativeMinutes =
        roadCalc.success && roadCalc.legDurations
          ? roadCalc.legDurations
              .slice(0, index)
              .reduce((total, minutes) => total + minutes, 0)
          : index * 4;

      return {
        stop: stop._id,
        order: index + 1,
        scheduledTimeOffsetMinutes: cumulativeMinutes,
      };
    });

    // 3. Upsert route
    const route = await Route.findOneAndUpdate(
      { busNumber: rDef.busNumber },
      {
        $set: {
          academicYear: '2026–27',
          busNumber: rDef.busNumber,
          name: rDef.name,
          code: rDef.code,
          startingLocation: rDef.startingLocation,
          destination: DESTINATION_NAME,
          morningPickupTime: rDef.morningPickupTime,
          eveningDepartureTime: rDef.eveningDepartureTime,
          color: rDef.color,

          description:
            `Official VCE Route (2026–27) • Morning: ${rDef.morningPickupTime} • Evening: ${rDef.eveningDepartureTime}`,

          startPoint: {
            name: rDef.startingLocation,
            latitude: waypoints[0].latitude,
            longitude: waypoints[0].longitude,
            address: waypoints[0].address,
          },

          endPoint: {
            name: DESTINATION_NAME,
            latitude: waypoints[waypoints.length - 1].latitude,
            longitude: waypoints[waypoints.length - 1].longitude,
            address: waypoints[waypoints.length - 1].address,
          },

          stops: routeStopsPayload,

          roadGeometry: roadCalc.success
            ? roadCalc.roadGeometry
            : [],

          legDistances: roadCalc.success
            ? roadCalc.legDistances
            : [],

          legDurations: roadCalc.success
            ? roadCalc.legDurations
            : [],

          routingStatus: roadCalc.success ? 'ok' : 'error',
          routingError: roadCalc.success ? '' : roadCalc.error,

          distanceKm: roadCalc.success
            ? roadCalc.distanceKm
            : 0,

          estimatedDurationMinutes: roadCalc.success
            ? roadCalc.estimatedDurationMinutes
            : 0,

          active: true,
        },
      },
      {
        upsert: true,
        new: true,
        setDefaultsOnInsert: true,
      }
    );

    // 4. Add or update bus without overwriting its driver,
    // live GPS location, or other existing assignments.
    await Bus.findOneAndUpdate(
      { busNumber: rDef.busNumber },
      {
        $set: {
          busNumber: rDef.busNumber,
          registrationNumber: rDef.regNumber,
          assignedRoute: route._id,
        },

        $setOnInsert: {
          capacity: 50,
          model: 'Ashok Leyland / Tata Starbus AC',
          status: 'active',
          deviceStatus: 'offline',

          currentLocation: {
            latitude: null,
            longitude: null,
            speed: 0,
            heading: 0,
            updatedAt: null,
          },

          lastKnownStop: waypoints[0]._id,
        },
      },
      {
        upsert: true,
        new: true,
        setDefaultsOnInsert: true,
      }
    );

    console.log(
      `${rDef.busNumber} imported successfully. ` +
      `Stops: ${waypoints.length}. ` +
      `Routing: ${roadCalc.success ? 'OK' : 'FAILED'}`
    );
  }

  console.log('================================');
  console.log('VCE ROUTE IMPORT COMPLETED');
  console.log('Existing user accounts preserved.');
  console.log('Existing database records preserved.');
  console.log('================================');
}

// Export the safe import function
module.exports = {
  safeImportVCERoutes,
};