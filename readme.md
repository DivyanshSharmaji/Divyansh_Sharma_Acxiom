# AcxiomCRM

A role-based sales CRM built with an **ASP.NET Core 10 Web API**, **EF Core 10 + MySQL**, and a **Bootstrap 5 / Vanilla JS / Chart.js** frontend.

It covers customers, leads (with transactional lead-to-customer conversion), an opportunity pipeline with weighted revenue, follow-ups with overdue detection, activity logging, RBAC, account lockout, a dashboard, CSV reports, and an audit log.

## Demo run 
** Login Page ** 
![Login Image](image.png)

** Admin  Dashboard**

![Admin Dashboard](image-1.png)

** Sales Executive Dashboard**

![Sales Executive ](image-2.png)

** Manager  Dashboard**

![Manager Dashboard](image-3.png)

## Architecture

```text
Frontend (localhost:5500)  <-- JSON + cookies -->  Backend API (localhost:5076)  -->  MySQL (localhost:3306, db: acxiom_crm)
HTML, Bootstrap, JS, Chart.js                      ASP.NET Core 10, Identity, EF Core
```

- **Decoupled:** `frontend/` is plain static files and talks to `backend/` only through REST endpoints.
- **Validated twice:** client-side in `validation.js`, then again on the server with DTO annotations and controller checks.
- **Role-scoped queries:** `SalesExecutive` users only ever see records assigned to them, enforced at the query level.
- **Transactional conversion:** converting a lead runs inside one DB transaction, so there are no partial writes.
- **Audit trail:** logins, CRUD, conversions, role changes, resets, and unlocks are logged with JSON before/after values and the client IP.

## Tech Stack

| Layer | Tech |
| :--- | :--- |
| Backend | ASP.NET Core 10, Identity (cookie auth), EF Core 10 with `MySql.EntityFrameworkCore`, Swashbuckle (Swagger) |
| Frontend | HTML/CSS, Bootstrap 5.3.3, ES6+ JavaScript, Chart.js 4.4.4 |
| Database | MySQL 8.0+, schema `acxiom_crm`, `utf8mb4` / `utf8mb4_unicode_ci` |

## Project Structure

```text
Sales_crm/
├── backend/
│   ├── Controllers/    # Auth, Customers, Leads, Opportunities, FollowUps, Activities,
│   │                   # Dashboard, Reports, Users, AuditLogs
│   ├── Data/           # ApplicationDbContext, DbSeeder (roles + demo accounts)
│   ├── DTOs/           # Request/response DTOs per module
│   ├── Models/         # Entities (ApplicationUser, Customer, Lead, Opportunity, ...)
│   ├── Services/       # AuditService, CodeGeneratorService (CUST-0001, LEAD-0001)
│   ├── Migrations/
│   ├── appsettings.json
│   └── Program.cs      # Identity, cookies, CORS, Swagger, seeder
├── database/
│   └── 01_create_database.sql
├── frontend/
│   ├── css/styles.css
│   ├── js/             # api.js, validation.js, and one script per page
│   └── *.html          # login, register, dashboard, customers, leads, opportunities,
│                       # followups, activities, reports, users, auditlogs
└── README.md
```

## Prerequisites

- Git
- .NET SDK 10.0.x (`dotnet --info`)
- MySQL Server 8.0+ (`mysql --version`)
- Python 3.8+ or Node.js (just to serve the frontend)

## Getting Started

**1. Clone the repo**
```bash
git clone https://github.com/<your-username>/<your-repo-name>.git
cd Sales_crm
```

**2. Make sure MySQL is running on port 3306**
- Windows: `Get-Service -Name "*MySQL*"`, then `Start-Service MySQL80` if it's stopped
- Linux: `sudo systemctl status mysql`
- macOS: `brew services list`

**3. Create the database**

Easiest option is to run this in MySQL Workbench or the MySQL command line client:
```sql
CREATE DATABASE IF NOT EXISTS acxiom_crm
CHARACTER SET utf8mb4
COLLATE utf8mb4_unicode_ci;
```
Or run the script from the terminal:
```bash
# Linux / macOS / Git Bash
mysql -u root -p < database/01_create_database.sql

# Windows PowerShell (PowerShell doesn't support "<")
Get-Content .\database\01_create_database.sql | & "C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe" -u root -p
```

**4. Set your MySQL password**

In `backend/appsettings.json`, update the connection string:
```json
"DefaultConnection": "Server=localhost;Port=3306;Database=acxiom_crm;Uid=root;Pwd=YOUR_MYSQL_PASSWORD;"
```
> Don't commit your real password. Swap it back to a placeholder before pushing.

**5. Install `dotnet-ef` and apply migrations**
```bash
dotnet tool install --global dotnet-ef
export PATH="$PATH:$HOME/.dotnet/tools"              # PowerShell: $env:PATH += ";$env:USERPROFILE\.dotnet\tools"

cd backend
dotnet restore
dotnet build
dotnet ef database update
```
The `Migrations/` folder is already in the repo, so you don't need to add a new migration unless you change the models.

**6. Start the backend (terminal 1)**
```bash
cd backend
dotnet run
```
It listens on `http://localhost:5076`. On first run, `DbSeeder` creates the roles and demo accounts. Swagger is at `http://localhost:5076/swagger`.

**7. Start the frontend (terminal 2)**
```bash
cd frontend
python -m http.server 5500        # or: npx serve -l 5500
```

**8. Open the app** at `http://localhost:5500/login.html`

> **Use `localhost`, not `127.0.0.1`.** The auth cookie is `HttpOnly` with `SameSite=Lax`, and browsers treat the two hosts as different sites, so the session won't stick if you mix them.

## Demo Accounts

| Role | Email | Password | Access |
| :--- | :--- | :--- | :--- |
| Admin | `admin@acxiom.com` | `Admin@123` | Everything, including user management and audit logs |
| Manager | `manager@acxiom.com` | `Manager@123` | All CRM records, team pipeline, user activity report |
| SalesExecutive | `sales@acxiom.com` | `Sales@123` | Only records assigned to them |

## Role Access

| Capability | Admin | Manager | SalesExecutive |
| :--- | :---: | :---: | :---: |
| Dashboard, Customers, Leads, Opportunities, Follow-Ups, Activities, Reports | All data | All data | Own records only |
| Assign records to other users | Yes | Yes | No |
| CSV export | Yes | Yes | Yes |
| User Activity report | Yes | Yes | No |
| Admin security stats on dashboard | Yes | No | No |
| User management, unlock accounts, reset passwords | Yes | No | No |
| Audit logs | Yes | No | No |

## Key Business Rules

**Auth and security**
- Passwords need 8+ characters with upper, lower, digit, and special character.
- 5 failed logins locks the account for 15 minutes (HTTP `423`). Admins can unlock it.
- Inactive users can't sign in (`403`). Public registration always creates a `SalesExecutive`.

**Customers**
- Auto codes like `CUST-0001`. Email and 10-digit phone must be unique (`409` on duplicates).
- Delete is a soft deactivation (`Status = "Inactive"`).

**Leads**
- Auto codes like `LEAD-0001`. Sources: `Website`, `LinkedIn`, `Referral`, `Advertisement`, `Other`. Priorities: `Low`, `Medium`, `High`.
- Status flow: `New` → `Contacted` → `Qualified`, with `Unqualified` and `Lost` as side exits. `Converted` is final.
- Conversion (`POST /api/leads/{id}/convert`) only works on `Qualified` leads and is blocked if the email or phone already belongs to a customer. In one transaction it creates the customer, optionally an opportunity in `Qualification`, marks the lead `Converted`, and writes an audit entry.
- Deleting a lead that has linked records marks it `Lost` instead of removing it.

**Opportunities**
- Stages: `Qualification`, `Proposal`, `Negotiation`, `Won`, `Lost`. `Won` forces probability to 100, `Lost` forces it to 0.
- Weighted pipeline = `Round(Amount * Probability / 100, 2)`.
- Active deals need `Amount > 0`, probability 0 to 100, and a close date that isn't in the past.

**Follow-ups and activities**
- Each one must link to a customer or a lead. Types: `Call`, `Meeting`, `Email`, `Task`.
- Follow-up statuses: `Planned`, `Completed`, `Missed`, `Cancelled`. Planned ones can't be dated in the past, and any planned follow-up past its date is flagged overdue.
- Activity statuses: `Pending`, `Completed`, `Cancelled`.

**Dashboard and reports**
- Date filters: all time, today, week, month, custom. 8 KPI cards plus 3 charts (lead status doughnut, pipeline by stage bar, monthly won sales line).
- Six reports: Pipeline, Sales Conversion, Customers, Leads, Follow-Ups, and User Activity (Admin/Manager). Each can be exported to CSV.

## Database

| Table | Notes |
| :--- | :--- |
| `AspNetUsers` (+ other Identity tables) | Adds `FullName`, `IsActive`, `CreatedDate` |
| `Customers` | Unique `CustomerCode`, `Email`, `Phone` |
| `Leads` | Unique `LeadCode` |
| `Opportunities` | FK to `Customers` (restrict) and nullable `Leads` (set null) |
| `FollowUps` | Nullable FKs to `Customers` and `Leads` |
| `Activities` | Nullable FKs to `Customers` and `Leads` |
| `AuditLogs` | `Action`, `EntityName`, `RecordId`, JSON `OldValue`/`NewValue`, `IpAddress` |

Every owned record has `CreatedBy` / `AssignedTo` foreign keys to users (restrict on delete).

## API Reference

Base URL: `http://localhost:5076` (Swagger at `/swagger`). All endpoints need auth unless noted.

| Area | Endpoints |
| :--- | :--- |
| Auth | `POST /api/auth/login` (public), `POST /api/auth/register` (public), `POST /api/auth/logout`, `GET /api/auth/me`, `GET /api/auth/assignees` |
| Customers | `GET/POST /api/customers`, `GET/PUT/DELETE /api/customers/{id}` |
| Leads | `GET/POST /api/leads`, `GET/PUT/DELETE /api/leads/{id}`, `POST /api/leads/{id}/convert` |
| Opportunities | `GET/POST /api/opportunities`, `GET/PUT/DELETE /api/opportunities/{id}` |
| Follow-Ups | `GET/POST /api/followups`, `GET/PUT/DELETE /api/followups/{id}`, `POST /api/followups/{id}/complete` |
| Activities | `GET/POST /api/activities`, `GET/PUT/DELETE /api/activities/{id}` |
| Dashboard | `GET /api/dashboard?range=all\|today\|week\|month\|custom&from=&to=` |
| Reports | `GET /api/reports/{customers\|leads\|followups\|pipeline\|conversion}`, `GET /api/reports/user-activity` (Admin, Manager) |
| Users (Admin) | `GET/POST /api/users`, `PUT /api/users/{id}`, `POST /api/users/{id}/reset-password`, `POST /api/users/{id}/unlock` |
| Audit Logs (Admin) | `GET /api/auditlogs?userId=&module=&actionName=&from=&to=` (latest 200) |

List endpoints take filters like `search`, `status`, `stage`, `assignedTo`, and `date`. Swagger lists them all.

## Runtime Config

Set in `backend/Program.cs`:
- Cookie `AcxiomCRM.Auth`: `HttpOnly`, `SameSite=Lax`, 8-hour sliding expiry. Returns plain `401`/`403` instead of redirecting.
- CORS (`FrontendPolicy`) allows credentials from localhost origins.
- The frontend's API address is `API_BASE` on line 1 of `frontend/js/api.js`. Change it if you change the backend port in `launchSettings.json`.

## Useful Commands

Run from `Sales_crm/backend`:
```bash
dotnet build
dotnet run
dotnet ef migrations add <Name>        # after changing models
dotnet ef database update
dotnet ef migrations remove            # undo last migration (if not applied)
dotnet ef database drop --force        # wipes everything, then run database update again
```

## Troubleshooting

| Problem | Fix |
| :--- | :--- |
| `mysql: command not found` (Git Bash) | Use MySQL Workbench / the command line client, or call `mysql.exe` from `C:\Program Files\MySQL\MySQL Server 8.0\bin\` |
| PowerShell: `'<' operator is reserved` | Use the `Get-Content ... \| mysql.exe` form from step 3 |
| `dotnet ef` not found | `dotnet tool install --global dotnet-ef` and add `~/.dotnet/tools` to `PATH` |
| `NU1202` package not compatible with net10.0 | Pin packages with `--version 10.*` |
| Missing `Microsoft.EntityFrameworkCore.Design` | `dotnet add package Microsoft.EntityFrameworkCore.Design --version 10.*`, then `dotnet restore` |
| 404 on `http://localhost:5076/` | There's no page at the root. Use `/swagger` or the frontend at `:5500/login.html` |
| Bounced to login or `401` after signing in | Open the frontend via `localhost:5500`, not `127.0.0.1` or `file://` |
| `Cannot reach backend server` | Start `dotnet run` and check the port matches `API_BASE` |
| MySQL `Access denied for user 'root'` | Fix `Pwd=` in `backend/appsettings.json` |

