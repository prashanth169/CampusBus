# CampusBus – Smart College Bus Tracking System

A centralized, production-ready college bus transit and live GPS tracking web application built for students, drivers, and institutional transport administrators.

---

## 🚀 Key Features

### 🎓 1. Student Portal
- **Real-Time Map Tracking**: Live moving bus marker with accurate heading rotation, current speed, and road polylines.
- **Dynamic ETA Predictions**: Instant arrival calculations for the student's designated pick-up stop.
- **Route Timeline**: Step-by-step checklist of upcoming and passed stops with landmarks and coordinates.
- **Driver Info**: In-charge operator name, photo avatar, rating, and quick one-tap direct calling.
- **Digital Bus Pass**: Interactive pass card showing verified student enrollment, bus allocation, and roll number.
- **Attendance Records**: Historical log of student boarding check-ins.
- **Transit Notifications**: Instant alerts for route delays, vehicle changes, and college transit announcements.

### 🚌 2. Driver Console
- **Start / Complete Journeys**: Easily start morning pickup, evening drop, or special transit trips with collision prevention.
- **Live Location Streaming**:
  - **Browser Geolocation API**: Continuous GPS tracking directly from the driver's device.
  - **Demo Route Simulation Mode**: Integrated interactive test simulation with variable speed (1x, 2x, 5x) for testing without physical driving.
- **Real-Time Delay Reporting**: Broadcast estimated delay minutes with custom reasons and optional automatic Email and SMS dispatch.
- **Emergency SOS Dispatch**: High-priority alert that immediately flashes audio-visual alarms on the administrator monitoring dashboard.
- **Passenger Manifest**: Real-time roster of registered student passengers for each scheduled stop.

### ⚡ 3. Administrator Operations Command Center
- **Live Fleet Monitoring**: Master interactive map displaying all operational buses simultaneously with live status indicators.
- **Student Management**: Full CRUD operations, roll number assignment, bus/stop allocation, and CSV export.
- **Driver Management**: Driver registration, license verification, experience tracking, and bus assignment.
- **Bus Fleet Inventory**: Vehicle registration, seating capacity, model, and active driver allocation.
- **Route Builder & Stop Sequencer**: Interactive route creator with ordered stops, distance estimation, and waypoints.
- **Trip Audit & Dispatch**: Remote start, cancellation, and audit log of completed journeys.
- **Attendance & Manifest Logs**: Daily boarding verification records with status filters and CSV export.
- **Multi-Channel Broadcasts**: Dispatch announcements across In-App feeds (Socket.IO), Email (Nodemailer Gmail SMTP), and SMS (MSG91).
- **Reports & Analytics**: Visual charts for daily trip volume, fleet capacity utilization, and punctuality rate.
- **System Health Monitor**: Live diagnostic indicators for Database, Email SMTP, MSG91 SMS, and Map engines.

---

## 🛠️ Technology Stack

| Layer | Technologies |
|---|---|
| **Frontend** | React 18, Vite 6, Tailwind CSS, React Router v6, Axios, Lucide React, Leaflet & OpenStreetMap |
| **Backend** | Node.js, Express.js, Socket.IO, Mongoose, JWT, bcryptjs |
| **Database** | MongoDB Atlas (with automatic zero-config In-Memory MongoDB fallback) |
| **External Integrations** | Google Maps JavaScript API (with active Leaflet fallback), MSG91 SMS Gateway, Nodemailer Gmail SMTP |

---

## 🎨 UI/UX Design System

- **Primary Color**: Navy Blue (`#142D4E`)
- **Secondary Color**: Royal Blue (`#2563EB`)
- **Accent Color**: Teal (`#0D9488`)
- **Background**: Soft Off-White (`#F8FAFC`)
- **Cards**: Pure White (`#FFFFFF`)
- **Main Text**: Dark Slate (`#1E293B`)
- **Secondary Text**: Slate Grey (`#64748B`)
- **Borders**: Light Grey (`#E2E8F0`)

---

## 📋 Default Demo Accounts

The system automatically populates realistic test data if the database is initially empty:

| Role | Email | Password | Assigned Vehicle / Stop |
|---|---|---|---|
| **Administrator** | `admin@campusbus.edu` | `Admin@123` | Full Fleet Management Access |
| **Driver (Rajesh Kumar)** | `driver@campusbus.edu` | `Driver@123` | Bus `BUS-01` (Active Trip) |
| **Driver (Suresh Singh)** | `suresh.driver@campusbus.edu` | `Driver@123` | Bus `BUS-02` |
| **Student (Aarav Sharma)** | `student@campusbus.edu` | `Student@123` | Bus `BUS-01` / Stop: HSR Layout Sector 2 |
| **Student (Priya Nair)** | `priya.nair@campusbus.edu` | `Student@123` | Bus `BUS-01` / Stop: Koramangala |
| **Super Admin** | Configured via `.env` | Configured via `.env` | Master Superadmin Access |

---

## ⚙️ Quick Start Installation

### Prerequisites
- Node.js (v18+ recommended)
- npm or yarn

### 1. Clone or Open Project
```bash
cd campusbus
```

### 2. Environment Configuration
Copy `.env.example` to `server/.env`:
```bash
cp .env.example server/.env
```
Edit `server/.env` with your desired configuration:
- `MONGODB_URI`: MongoDB Atlas connection string (if left empty or invalid, the backend automatically uses In-Memory MongoDB for local testing).
- `JWT_SECRET`: Any secure random secret string.
- `EMAIL_USER` & `EMAIL_APP_PASSWORD`: Gmail App Password for sending real emails.
- `MSG91_AUTH_KEY` & `MSG91_SENDER_ID`: MSG91 credentials for sending transactional SMS.
- `GOOGLE_MAPS_API_KEY`: Google Maps JavaScript API key (if omitted, Leaflet + OpenStreetMap runs automatically).

### 3. Install Dependencies
```bash
# Install Server Dependencies
cd server
npm install

# Install Client Dependencies
cd ../client
npm install
```

### 4. Run Application
```bash
# Start Backend Server (runs on http://localhost:5000)
cd server
npm start

# In a separate terminal, start Frontend (runs on http://localhost:5173)
cd client
npm run dev
```

Open `http://localhost:5173` in your browser. Use the 1-click demo login buttons to instantly test any role.

---

## 📡 REST API Documentation

### Authentication (`/api/auth`)
- `POST /api/auth/login`: Authenticate and receive JWT token.
- `GET /api/auth/me`: Fetch authenticated user profile and transit details.
- `POST /api/auth/change-password`: Update password securely with bcrypt.
- `POST /api/auth/forgot-password`: Request password reset token.
- `POST /api/auth/reset-password`: Reset password using token.

### Vehicle Fleet (`/api/buses`)
- `GET /api/buses`: List all buses with drivers, routes, and live locations.
- `GET /api/buses/:id`: Detailed bus information and assigned student passengers.
- `GET /api/buses/:id/location`: Latest real-time coordinates, speed, and heading.
- `POST /api/buses`: Register new bus (Admin only).
- `PUT /api/buses/:id`: Update bus properties or reassign driver (Admin only).
- `DELETE /api/buses/:id`: Remove bus (Admin only).

### Routes & Stops (`/api/routes`, `/api/stops`)
- `GET /api/routes`: List all transit routes with populated stops.
- `POST /api/routes`: Create route with ordered waypoints.
- `GET /api/stops`: List all geographic stop points with coordinates.
- `POST /api/stops`: Create new stop point.

### Real-Time Trips (`/api/trips`)
- `POST /api/trips/start`: Driver starts journey (Morning pickup, Evening drop).
- `POST /api/trips/:id/location`: Send GPS coordinate update and calculate upcoming stop ETA.
- `POST /api/trips/:id/delay`: Report transit delay with minutes and reason.
- `POST /api/trips/:id/emergency`: Trigger urgent SOS alert.
- `POST /api/trips/:id/complete`: Complete and archive active journey.
- `GET /api/trips/active`: Fetch all vehicles currently in transit.
- `GET /api/trips/history`: Paginated history of completed journeys.

### Attendance & Boarding (`/api/attendance`)
- `GET /api/attendance/my`: Student view their personal boarding attendance.
- `GET /api/attendance/daily`: Admin/Driver view daily manifest for any vehicle.
- `POST /api/attendance`: Record student boarding check-in.

### Notifications & Analytics (`/api/notifications`, `/api/analytics`)
- `GET /api/notifications`: Fetch user-specific notifications.
- `POST /api/notifications/broadcast`: Dispatch announcement via In-App, Email, and SMS.
- `GET /api/analytics/dashboard`: Operational statistics and 7-day trip volume chart data.
- `GET /api/analytics/system-health`: Live external service status diagnostics.

---

## 🔌 Real-Time Socket.IO Events

| Event Name | Direction | Payload Description |
|---|---|---|
| `join_bus` | Client -> Server | Bus ID to subscribe to live updates. |
| `leave_bus` | Client -> Server | Bus ID to unsubscribe. |
| `driver_location_update` | Client -> Server | Real-time GPS: `{ tripId, busId, latitude, longitude, speed, heading }`. |
| `bus_location_update` | Server -> Client | Broadcasted to `bus_{id}` and admin room with latest coordinates and ETA. |
| `bus_approaching_stop` | Server -> Client | Triggered when bus is within 500m of the upcoming stop. |
| `trip_started` | Server -> Client | Broadcasted when driver commences route journey. |
| `trip_delayed` | Server -> Client | Broadcasted when driver logs traffic or weather delay. |
| `emergency_alert` | Server -> Client | High-priority SOS event broadcasted to dispatch room. |
| `trip_completed` | Server -> Client | Triggered when driver concludes trip. |

---

## 🚢 Production Deployment Instructions

1. **Backend**:
   - Set `NODE_ENV=production`.
   - Configure persistent `MONGODB_URI` from MongoDB Atlas.
   - Deploy on any Node.js hosting platform (AWS EC2, Render, Railway, DigitalOcean).
2. **Frontend**:
   - Run `npm run build` inside `client/`.
   - The compiled static production bundle will be generated in `client/dist`.
   - Serve static assets via Nginx, Vercel, Netlify, or Express static middleware.
