# Reporting System

A reporting system for cash recyclers in Automated Cash Payment Terminal machines. It detects recyclers and machine components that are dirty or faulty by comparing each unit against the normal rate for its model, and reports which machines need cleaning or repair.

## How It Works

1. **Machine Events & Data Warehouse (MySQL):**
   Machine transaction, status, and fault events are stored in a source MySQL database (`mock_lincstation`), with a built-in mock generator (`mock`) for simulating units and historical events. A Spring Batch job (`statsRefreshJob`) periodically syncs dimension data and aggregates daily counts into a separate MySQL data warehouse (`mock_lincstation_dwh`).
2. **Fault & Component Detection (Backend REST API):**
   The backend evaluates each machine over a rolling window (90 days by default) and compares it to the median of its model:
   - Assigns an overall health tier (`OK`, `WATCH`, `CRITICAL`, or `NO_BASELINE`).
   - Detects component-level issues (`SCANNER`, `RECYCLER`, `PAYOUT`, `JAM`, `FLOAT`) and flags them as `ACTIVE` or `RECURRING`.
   - Exposes unit rankings, model statistics, daily fault/component charts, and event histories via a REST API (`/api/...`), along with actions to mark components as OK after cleaning/repair or reset a unit's baseline.
3. **Reporting Dashboard (Angular Frontend):**
   The Angular web application displays units that need attention, detailed per-unit diagnostics and charts, top machines by specific fault type, per-model summaries, and a built-in help page.

## Project Structure

| Folder | Description |
| --- | --- |
| [`ReportingSystem/`](ReportingSystem/) | Spring Boot backend: mock event generator, Spring Batch ETL job, scoring/issue engines, and REST API (`http://localhost:8080`). |
| [`ReportingSystemFront/reporting-ui/`](ReportingSystemFront/reporting-ui/) | Angular frontend dashboard with ECharts visualizations (`http://localhost:4200`, proxying `/api` to the backend). |

## Technologies

- **Backend:** Java 17, Spring Core, Spring Boot, Spring MVC, Spring Batch, Spring JDBC, REST API, Maven
- **Database:** MySQL 8
- **Frontend:** Angular, TypeScript, ECharts

## Running Locally

### 1. Database & Backend (`ReportingSystem/`)
1. Run `ReportingSystem/src/main/resources/db/schema.sql` and `ReportingSystem/src/main/resources/db/schema_mock_key.sql` in MySQL 8 to initialize the source schema (`mock_lincstation`). The data warehouse schema (`mock_lincstation_dwh`) and its tables are created automatically on startup.
2. Update your MySQL username and password in `ReportingSystem/src/main/resources/application-dev.yml`.
3. Start the backend from `ReportingSystem/`:
   ```bash
   mvn spring-boot:run
   ```
   The API listens on `http://localhost:8080`. Run unit tests with `mvn test`.

### 2. Frontend (`ReportingSystemFront/reporting-ui/`)
1. From `ReportingSystemFront/reporting-ui/`, install dependencies and start the dev server (or run `start-frontend.bat`):
   ```bash
   npm install
   npm start
   ```
2. Open `http://localhost:4200` in a browser.