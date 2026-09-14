# J & D Institute of Nursing - Faculty & Employee Leave Management Portal

Online cloud-enabled Employee Leave Portal with multi-device synchronization, hosted on **Vercel**, backed by **Neon Serverless PostgreSQL**, and version-controlled on **GitHub**.

---

## 🌟 Key Features

- **Multi-Device Cloud Sync**: Real-time synchronization across laptops, desktops, and mobile devices via Neon PostgreSQL.
- **Offline-First Resilience**: Instant UI rendering from local cache (`localStorage`) with background cloud synchronization.
- **Vercel Serverless Ready**: Automated deployment on Vercel edge infrastructure with zero server maintenance.
- **Dual Database Support**:
  - **Neon PostgreSQL (Cloud)**: Enabled automatically when `DATABASE_URL` is set.
  - **SQLite (Local Offline)**: Built-in local fallback (`data/leave_portal.db`) when running offline or without internet.
- **Full Faculty Leave Suite**:
  - Annual Leave Matrix & Balance Ledger
  - Daily Attendance Register with 75% Presence Rule compliance
  - Sandwich Leave calculations and consecutive-day limits
  - Automated official PDF reports and print letterhead generation

---

## 🚀 Quick Start Online (GitHub + Vercel + Neon)

### Step 1: Create Free Database on Neon
1. Go to [https://neon.tech](https://neon.tech) and log in.
2. Click **Create Project** and name it `employee-leave-portal`.
3. Copy your connection string (`DATABASE_URL`), which looks like:
   ```
   postgresql://neondb_owner:password@ep-cool-fog-123456.us-east-2.aws.neon.tech/neondb?sslmode=require
   ```

### Step 2: Push Code to GitHub
1. Go to [https://github.com/new](https://github.com/new) and create a repository named `employee-leave-portal`.
2. In your local portal directory, open terminal and link your repository:
   ```bash
   git remote add origin https://github.com/pintugehlot178-png/employee-leave-portal.git
   ```
3. Double-click `PUSH_TO_GITHUB.bat` to automatically stage, commit, and push your code to GitHub.

### Step 3: Deploy to Vercel
1. Go to [https://vercel.com](https://vercel.com) and log in.
2. Click **Add New...** ➔ **Project**.
3. Select your `employee-leave-portal` repository from GitHub and click **Import**.
4. In the **Environment Variables** section:
   - **Name**: `DATABASE_URL`
   - **Value**: *(Paste your Neon PostgreSQL connection string from Step 1)*
5. Click **Deploy**.
6. Once deployed (typically under 1 minute), your portal will be live online at:
   `https://employee-leave-portal.vercel.app` (or your custom project name).

---

## 💻 Running Locally

### Option A: 1-Click Launch
Double-click `START_PORTAL.bat` (or `click.bat`). It will automatically install dependencies (first-time only) and open `http://localhost:5000` in your browser.

### Option B: Terminal Command
```bash
npm install
npm start
```

To connect your local server to your Neon cloud database, create a `.env` file in the project folder:
```env
DATABASE_URL=postgresql://neondb_owner:password@ep-cool-fog-123456.us-east-2.aws.neon.tech/neondb?sslmode=require
PORT=5000
```

---

## 📁 Project Structure

```
employee-leave-portal/
├── api/
│   └── index.js              # Vercel serverless function entrypoint
├── server.js                 # Express server with REST & state sync endpoints
├── database.js               # Unified database layer (Neon Postgres + SQLite)
├── index.html                # Single Page Application HTML shell
├── app.js                    # Core portal logic, leave rules & cloud sync
├── styles.css                # Premium responsive UI styling & themes
├── vercel.json               # Vercel routing & serverless configuration
├── PUSH_TO_GITHUB.bat        # 1-Click script to push updates to GitHub
├── START_PORTAL.bat          # 1-Click launcher for local Node.js server
├── package.json              # Project dependencies & scripts
├── .env.example              # Environment variables template
└── .gitignore                # Git ignore rules
```
