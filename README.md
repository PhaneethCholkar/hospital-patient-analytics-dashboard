# CareFlow // Hospital Patient Analytics Dashboard

A premium clinical operations intelligence dashboard designed to optimize patient care, wait times, bed capacity, and physician workloads. The system combines a **Python Flask** backend with a **SQLite** database, served on a high-fidelity glassmorphic dark-theme frontend utilizing **Chart.js** and **Lucide Icons**.

## 🚀 Live Demo Quickstart

### Prerequisites
Make sure **Python 3.x** is installed on your system.

### Installation
1. Clone this repository (or navigate to the project directory):
   ```bash
   git clone https://github.com/PhaneethCholkar/hospital-patient-analytics-dashboard.git
   cd hospital-patient-analytics-dashboard
   ```

2. Install dependencies:
   ```bash
   pip install Flask
   ```

3. Run the application:
   ```bash
   python app.py
   ```

4. Open your browser and navigate to:
   👉 **http://localhost:5000**

---

## 🛠️ Technology Stack & Core Modules

- **Backend Framework:** Python (Flask) for REST API endpoints and asset serving.
- **Database Engine:** SQL (SQLite) utilizing the native Python `sqlite3` driver.
- **Frontend Architecture:** Single Page Application (SPA) structure using HTML5, Vanilla JavaScript, and custom CSS3.
- **Data Visualizations:** Chart.js (via CDN) rendering responsive, customized medical grids.
- **Icons Library:** Lucide Icons (via CDN).

### File Structure
- `app.py`: Main Flask server, API endpoints, time-series forecasting, and query handlers.
- `database.py`: SQL table creation, relations, and mock data generators (seeding script).
- `templates/index.html`: Base HTML layout housing all dashboard panels and console interfaces.
- `static/css/style.css`: Design system detailing HSL color grids, glassmorphism cards, and printable reports.
- `static/js/app.js`: Client-side coordinator directing charts, filters, modals, LACE index calculations, and SQL bindings.

---

## 📊 Analytical & Clinical Models

### 1. Readmission Risk Classifier (LACE Index)
CareFlow incorporates the **LACE Index** algorithm to evaluate patient readmission risk within 30 days of discharge. It evaluates:
- **L (Length of stay):** Calculated in days. (0 pts for 1 day, 1 pt for 2, 2 pts for 3, 3 pts for 4-6, 4 pts for 7+ days).
- **A (Acuity of admission):** 3 points if patient intake was an *Emergency*, 0 points if planned/referred.
- **C (Comorbidities):** Charlson Comorbidity Index approximation (0 to 4 points based on chronic conditions count).
- **E (Emergency department visits):** Number of emergency visits in the past 6 months (up to 4 points).

**LACE Risk Levels:**
- **Score < 10:** Low Risk (outpatient follow-up recommended).
- **Score 10 - 14:** Medium Risk (post-discharge nurse callback and primary care follow-up).
- **Score >= 15:** High Risk (enrolled in the Transitions of Care management program, pharmacist-led bed reconciliation, home-health referral).

### 2. Bed Occupancy Forecasting (Holt's Method)
Predicts future patient admissions for the next 14 days by performing **Double Exponential Smoothing** (Holt's Linear Trend method) on the preceding 30 days of intakes.
- Adjusts for level smoothing ($\alpha = 0.3$) and trend smoothing ($\beta = 0.2$) parameters.
- Protects capacity limits by issuing active automated warning notices if projected volumes exceed 85%.

---

## 🗄️ Database Schema & SQL Console

The application runs on a local SQLite database (`hospital.db`) containing the following relation tables:

```sql
-- Patients Table
CREATE TABLE patients (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    age INTEGER NOT NULL,
    gender TEXT NOT NULL,
    comorbidities_count INTEGER NOT NULL,
    prior_emergencies INTEGER NOT NULL
);

-- Doctors Table
CREATE TABLE doctors (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    specialization TEXT NOT NULL,
    department TEXT NOT NULL,
    status TEXT NOT NULL -- 'On Duty' or 'Off Duty'
);

-- Admissions Table
CREATE TABLE admissions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    patient_id INTEGER,
    doctor_id INTEGER,
    admission_date TEXT NOT NULL, -- ISO Timestamp
    discharge_date TEXT,          -- ISO Timestamp (NULL if active)
    admission_type TEXT NOT NULL, -- 'Emergency', 'Planned', 'Referral'
    severity TEXT NOT NULL,       -- 'Low', 'Moderate', 'High'
    ward TEXT NOT NULL,           -- 'Ward A', 'Ward B', 'Ward C', 'ICU', 'CCU'
    wait_time INTEGER NOT NULL,   -- Minutes
    treatment_duration INTEGER,   -- Stay length in days
    diagnosis TEXT NOT NULL,
    status TEXT NOT NULL,         -- 'Admitted', 'Discharged'
    lace_score INTEGER,
    readmission_risk TEXT,
    FOREIGN KEY (patient_id) REFERENCES patients(id),
    FOREIGN KEY (doctor_id) REFERENCES doctors(id)
);
```

### 💻 Interactive SQL Console
A built-in SQL interface allows clinical leads to query the SQLite schemas directly from the browser:
- Restricted to secure read-only commands (`SELECT` and `WITH` CTEs).
- Renders results dynamically into high-contrast spreadsheet grids.
- Includes quick presets (e.g. tracking high-risk patients, doctor workloads, and ward capacity levels).
