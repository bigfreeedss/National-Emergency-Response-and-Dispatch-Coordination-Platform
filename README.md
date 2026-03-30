# National Emergency Response Platform
### CPEN 421 — Phase 2: Backend Implementation

## Architecture

```
Client → API Gateway (Nginx :80)
           ├── /auth/*       → Auth Service       (:3001) [PostgreSQL: users_db]
           ├── /incidents/*  → Incident Service   (:3002) [PostgreSQL: incidents_db]
           ├── /responders/* → Incident Service   (:3002)
           ├── /vehicles/*   → Dispatch Service   (:3003) [PostgreSQL: dispatch_db + Redis]
           └── /analytics/*  → Analytics Service  (:3004) [PostgreSQL: analytics_db]

Message Bus: RabbitMQ (emergency.exchange, topic routing)
  incident.created      → Analytics
  unit.dispatched       → Dispatch, Analytics
  incident.resolved     → Dispatch, Analytics
  hospital.capacity_updated → Analytics
```

## Quick Start

### Prerequisites
- Docker Desktop installed and running
- Docker Compose v2+

### 1. Clone / unzip the project
```bash
cd emergency-platform
```

### 2. Start all services
```bash
docker compose up --build
```

Services start in dependency order. Allow ~30 seconds for all health checks to pass.

### 3. Verify all services are healthy
```bash
curl http://localhost/health                    # API Gateway
curl http://localhost:3001/health               # Auth Service
curl http://localhost:3002/health               # Incident Service
curl http://localhost:3003/health               # Dispatch Service
curl http://localhost:3004/health               # Analytics Service
curl http://localhost:15672                     # RabbitMQ Management UI (rmq_user / rmq_pass)
```

## API Usage Examples

### Register the first system admin
```bash
curl -X POST http://localhost:3001/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Admin User",
    "email": "admin@emergency.gh",
    "password": "SecurePass123!",
    "role": "system_admin"
  }'
```

### Login
```bash
curl -X POST http://localhost:3001/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@emergency.gh","password":"SecurePass123!"}'
```
Copy the `accessToken` from the response and use it as `Bearer <token>` for all subsequent requests.

### Add a responder (police station)
```bash
curl -X POST http://localhost:3002/responders \
  -H "Authorization: Bearer <TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Accra Central Police Station",
    "type": "police_station",
    "latitude": 5.5502,
    "longitude": -0.2174,
    "region": "Greater Accra"
  }'
```

### Create an incident (auto-dispatches nearest responder)
```bash
curl -X POST http://localhost:3002/incidents \
  -H "Authorization: Bearer <TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{
    "citizen_name": "Kwame Mensah",
    "citizen_phone": "+233201234567",
    "incident_type": "crime",
    "latitude": 5.5600,
    "longitude": -0.2050,
    "notes": "Armed robbery in progress"
  }'
```

### Register a vehicle
```bash
curl -X POST http://localhost:3003/vehicles/register \
  -H "Authorization: Bearer <TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{
    "plate_number": "GR-1234-24",
    "vehicle_type": "police_car",
    "station_id": "<RESPONDER_ID>"
  }'
```

### Push a GPS update (driver)
```bash
curl -X POST http://localhost:3003/vehicles/<VEHICLE_ID>/location \
  -H "Authorization: Bearer <DRIVER_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{"latitude": 5.5580, "longitude": -0.2080, "speed_kmh": 65}'
```

### WebSocket — subscribe to live tracking
```javascript
const { io } = require('socket.io-client');
const socket = io('http://localhost:3003', {
  auth: { token: '<ACCESS_TOKEN>' }
});
socket.emit('subscribe:incident', '<INCIDENT_ID>');
socket.on('location:update', (data) => console.log(data));
```

### View analytics
```bash
curl http://localhost:3004/analytics/response-times \
  -H "Authorization: Bearer <TOKEN>"

curl http://localhost:3004/analytics/incidents-by-region \
  -H "Authorization: Bearer <TOKEN>"

curl http://localhost:3004/analytics/resource-utilization \
  -H "Authorization: Bearer <TOKEN>"
```

## Service Ports Reference

| Service              | Port  | Purpose                          |
|----------------------|-------|----------------------------------|
| API Gateway (Nginx)  | 80    | Single entry point               |
| Auth Service         | 3001  | JWT auth, user management        |
| Incident Service     | 3002  | Incidents, responders, dispatch  |
| Dispatch Service     | 3003  | GPS tracking, WebSocket          |
| Analytics Service    | 3004  | KPIs and aggregated stats        |
| PostgreSQL (auth)    | 5433  | users_db                         |
| PostgreSQL (incident)| 5434  | incidents_db                     |
| PostgreSQL (dispatch)| 5435  | dispatch_db                      |
| PostgreSQL (analytics)| 5436 | analytics_db                     |
| Redis                | 6379  | Location cache                   |
| RabbitMQ             | 5672  | Message broker                   |
| RabbitMQ UI          | 15672 | Management dashboard             |

## Stopping the Platform
```bash
docker compose down          # stop containers
docker compose down -v       # stop and delete all data volumes
```
