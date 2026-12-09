# Campus Bus Mate – Multi-College Bus Management & Live Tracking Platform

A centralized, multi-college college bus transit management and live GPS tracking platform built for students, verified drivers, and institutional transport administrators.

---

## Key Features

### 1. Multi-College Architecture
- **College Isolation**: Each college maintains its own administrators, drivers, buses, routes, students, trips, and attendance logs.
- **Shared Predefined Bus Stops**: Colleges can reuse shared predefined stops created by other colleges without duplicating stop records or transferring ownership.
- **Vasavi College Preservation**: All 11 official Vasavi College of Engineering (VCE) routes (`BUS 11` through `BUS 20`, including `BUS 15A`) and Hyderabad bus stops are preserved and associated with Vasavi College.
- **Searchable College Selection**: Dynamic searchable college dropdowns across registration, student bus search, driver registration, and superadmin dashboards.

### 2. Student Portal & Authentication
- **Student Registration + Email OTP**: Full name, email address, mobile number, college selection, strong password validation, and 6-digit email OTP verification with expiration, resend cooldown, and rate limiting.
- **Google Sign-In & Sign-Up**: "Continue with Google" / "Sign in with Google" backed by Google Identity Services and backend `google-auth-library` token verification.
- **OTP Password Reset**: Forgot Password flow with email OTP verification, password strength rules, OTP invalidation after reset, and session invalidation across existing tokens.
- **Cross-College Bus Search & Live Tracking**: Students can select any college with a searchable dropdown, load all buses of that college, filter by route, bus number, or bus stop, inspect ordered stops, and track live GPS telemetry.

### 3. Driver Onboarding & Console
- **Driver Access Request Workflow**: Drivers submit registration details (full name, email, mobile, driving licence number & details, address, college selection, password) with initial `PENDING` status.
- **Admin Approval / Rejection**: College administrators review requests, approve or reject with reason, and automatically notify drivers by email and in-app notifications.
- **Live GPS Telemetry**: Start/complete trips, stream live coordinates via Socket.IO, report delays (with optional Email/SMS alerts), and dispatch SOS alerts.

### 4. Administrator Command Center
- **Backend-Only Admin Provisioning**: Administrators are provisioned exclusively via backend script (`server/scripts/createAdmin.js`) and scoped to their assigned college.
- **Interactive Map Stop Picker**: Search locations (Google Places when configured, or OpenStreetMap/Nominatim), auto-pan & zoom, place draggable marker, adjust coordinates manually, and auto-fill address via reverse geocoding.
- **Road-Snapped Route Builder**: Build ordered stop sequences using shared predefined stops or newly created map stops with OSRM / Google Directions road geometry calculation.

---

## Technology Stack

| Layer | Technologies |
|---|---|
| **Frontend** | React 18, Vite 6, Tailwind CSS, React Router v6, Axios, Lucide React, Leaflet & OpenStreetMap (with optional Google Maps JS API) |
| **Backend** | Node.js, Express.js, Socket.IO, Mongoose, JWT, bcryptjs, google-auth-library |
| **Database** | MongoDB Atlas (with automatic In-Memory MongoDB fallback) |
| **Integrations** | Google OAuth 2.0, Nodemailer (Gmail SMTP), MSG91 SMS Gateway, Google Maps / OSRM + Nominatim |

---

## Quick Start Installation

### Prerequisites
- Node.js (v18+ recommended)
- MongoDB Atlas URI (or local MongoDB)

### 1. Environment Configuration
Copy `.env.example` to `server/.env` and configure the environment variables:

```env
MONGODB_URI=your_mongodb_connection_string
JWT_SECRET=your_secure_jwt_secret
PORT=5000

EMAIL_USER=your_gmail_address
EMAIL_APP_PASSWORD=your_gmail_app_password

MSG91_AUTH_KEY=your_msg91_auth_key
MSG91_SENDER_ID=BUSMATE

GOOGLE_CLIENT_ID=your_google_oauth_client_id
GOOGLE_CLIENT_SECRET=your_google_oauth_client_secret

OTP_EXPIRY_MINUTES=10
OTP_RESEND_COOLDOWN_SECONDS=60

# Optional Google Maps API key (falls back cleanly to Leaflet + OpenStreetMap + Nominatim if omitted)
GOOGLE_MAPS_API_KEY=your_google_maps_api_key
```

> **Security Note**: Never commit `.env` or `server/.env` files to version control, and never expose `EMAIL_APP_PASSWORD`, `MSG91_AUTH_KEY`, `JWT_SECRET`, or `GOOGLE_CLIENT_SECRET` in frontend code.

### 2. Install Dependencies
```bash
cd server && npm install
cd ../client && npm install
```

### 3. Provision a College Administrator (Backend Only)
```bash
cd server
node scripts/createAdmin.js --name="Admin Name" --email="admin@college.edu" --password="Strong@Password1" --college="College Name" --mobile="+919848000000"
```

### 4. Run Application
```bash
# Terminal 1: Backend Server (http://localhost:5000)
cd server
npm start

# Terminal 2: Frontend Dev Server (http://localhost:5173)
cd client
npm run dev
```

---

## Core REST API Endpoints

### Authentication (`/api/auth`)
- `GET /api/auth/config` – Public Google OAuth / Maps availability config (no secrets)
- `POST /api/auth/register/student` – Register student & send email OTP
- `POST /api/auth/verify-otp` – Verify student registration OTP & activate account
- `POST /api/auth/resend-otp` – Resend OTP with cooldown & rate limit
- `POST /api/auth/login` – Email/password login
- `POST /api/auth/google` – Google ID token verification & login/registration
- `POST /api/auth/forgot-password` – Send password reset OTP
- `POST /api/auth/verify-reset-otp` – Verify password reset OTP
- `POST /api/auth/reset-password` – Update password after OTP verification & invalidate old sessions
- `POST /api/auth/change-password` – Authenticated password update
- `GET /api/auth/me` – Current authenticated user profile

### Colleges (`/api/colleges`)
- `GET /api/colleges` – List active approved colleges (supports `?search=...`)
- `GET /api/colleges/:id` – Get college summary
- `POST /api/colleges` – Create college (`superadmin` only)
- `PUT /api/colleges/:id` – Update college details (`admin` of college or `superadmin`)

### Drivers & Requests (`/api/drivers`)
- `POST /api/drivers/register` – Public driver registration & access request (`PENDING`)
- `GET /api/drivers/requests` – List access requests (college-scoped for admins)
- `POST /api/drivers/requests/:id/approve` – Approve driver request & notify by email
- `POST /api/drivers/requests/:id/reject` – Reject driver request & notify by email
- `GET /api/drivers/me/dashboard` – Driver dashboard data

### Buses, Routes & Shared Stops (`/api/buses`, `/api/routes`, `/api/stops`)
- `GET /api/buses` – List/search buses (`?collegeId=...&routeId=...&stopId=...&busNumber=...&search=...`)
- `GET /api/routes` – List/search routes (`?collegeId=...&q=...`)
- `GET /api/stops` – List shared predefined stops
- `GET /api/stops/geocode` & `GET /api/stops/reverse-geocode` – Search & reverse-geocode map locations
