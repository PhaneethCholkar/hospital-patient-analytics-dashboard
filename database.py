import sqlite3
import os
import random
from datetime import datetime, timedelta

DB_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'hospital.db')

def get_db_connection():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn

def calculate_lace(length_of_stay, is_emergency, comorbidities_count, prior_emergencies):
    # L - Length of stay points
    if length_of_stay <= 1:
        l_pts = 0
    elif length_of_stay == 2:
        l_pts = 1
    elif length_of_stay == 3:
        l_pts = 2
    elif length_of_stay >= 4 and length_of_stay <= 6:
        l_pts = 3
    else:
        l_pts = 4
        
    # A - Acuity points (emergency = 3, otherwise 0)
    a_pts = 3 if is_emergency else 0
    
    # C - Comorbidities points (up to 4)
    c_pts = min(comorbidities_count, 4)
    
    # E - Emergency visits points (up to 4)
    e_pts = min(prior_emergencies, 4)
    
    score = l_pts + a_pts + c_pts + e_pts
    
    if score < 9:
        risk = "Low"
    elif score < 14:
        risk = "Medium"
    else:
        risk = "High"
        
    return score, risk

def init_db(force=False):
    db_exists = os.path.exists(DB_PATH)
    if db_exists and not force:
        return

    conn = get_db_connection()
    cursor = conn.cursor()

    # Drop tables if forcing reset
    if force:
        cursor.execute("DROP TABLE IF EXISTS report_logs")
        cursor.execute("DROP TABLE IF EXISTS alerts")
        cursor.execute("DROP TABLE IF EXISTS admissions")
        cursor.execute("DROP TABLE IF EXISTS patients")
        cursor.execute("DROP TABLE IF EXISTS doctors")

    # Create Doctors table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS doctors (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        specialization TEXT NOT NULL,
        department TEXT NOT NULL,
        status TEXT NOT NULL
    )
    """)

    # Create Patients table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS patients (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        age INTEGER NOT NULL,
        gender TEXT NOT NULL,
        comorbidities_count INTEGER NOT NULL,
        prior_emergencies INTEGER NOT NULL
    )
    """)

    # Create Admissions table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS admissions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        patient_id INTEGER NOT NULL,
        doctor_id INTEGER NOT NULL,
        admission_date TEXT NOT NULL,
        discharge_date TEXT,
        admission_type TEXT NOT NULL,
        severity TEXT NOT NULL,
        ward TEXT NOT NULL,
        wait_time INTEGER NOT NULL,
        treatment_duration INTEGER,
        diagnosis TEXT NOT NULL,
        status TEXT NOT NULL,
        lace_score INTEGER,
        readmission_risk TEXT,
        FOREIGN KEY (patient_id) REFERENCES patients(id),
        FOREIGN KEY (doctor_id) REFERENCES doctors(id)
    )
    """)

    # Create Alerts table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS alerts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        timestamp TEXT NOT NULL,
        type TEXT NOT NULL,
        message TEXT NOT NULL,
        status TEXT NOT NULL
    )
    """)

    # Create Report Logs table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS report_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        timestamp TEXT NOT NULL,
        report_type TEXT NOT NULL,
        summary_data TEXT NOT NULL
    )
    """)

    conn.commit()

    # Seed Doctors
    doctors_seed = [
        ("Dr. Sarah Jenkins", "Cardiology", "Cardiology", "On Duty"),
        ("Dr. Marcus Vance", "Cardiology", "Cardiology", "On Duty"),
        ("Dr. Elena Rostova", "Oncology", "Oncology", "On Duty"),
        ("Dr. David Kim", "Pulmonology", "Pulmonology", "On Duty"),
        ("Dr. Lisa Warren", "Neurology", "Neurology", "On Duty"),
        ("Dr. James Patel", "Orthopedics", "Orthopedics", "On Duty"),
        ("Dr. Anita Desai", "General Medicine", "General Medicine", "On Duty"),
        ("Dr. Robert Chen", "General Medicine", "General Medicine", "On Duty"),
        ("Dr. William Foster", "Emergency Medicine", "Emergency", "On Duty"),
        ("Dr. Clara Oswald", "Emergency Medicine", "Emergency", "On Duty"),
        ("Dr. Simon Pegg", "Oncology", "Oncology", "Off Duty"),
        ("Dr. Timothy Gray", "Neurology", "Neurology", "Off Duty")
    ]
    cursor.executemany(
        "INSERT INTO doctors (name, specialization, department, status) VALUES (?, ?, ?, ?)",
        doctors_seed
    )

    # Seed Patients & Admissions
    first_names = ["John", "Jane", "Alice", "Bob", "Robert", "Mary", "Michael", "Patricia", "David", "Linda", 
                   "William", "Elizabeth", "Richard", "Barbara", "Joseph", "Susan", "Thomas", "Jessica", "Charles", "Sarah"]
    last_names = ["Smith", "Johnson", "Williams", "Brown", "Jones", "Miller", "Davis", "Garcia", "Rodriguez", "Wilson",
                  "Martinez", "Anderson", "Taylor", "Thomas", "Hernandez", "Moore", "Martin", "Jackson", "Thompson", "White"]
    
    diagnoses = {
        "Cardiology": ["Heart Failure", "Myocardial Infarction", "Arrhythmia", "Angina"],
        "Oncology": ["Lung Cancer", "Breast Cancer", "Colon Cancer", "Leukemia"],
        "Pulmonology": ["Pneumonia", "COPD Exacerbation", "Asthma Attack", "Bronchitis"],
        "Neurology": ["Stroke", "Transient Ischemic Attack", "Migraine", "Seizure"],
        "Orthopedics": ["Bone Fracture", "Osteoarthritis", "Joint Dislocation", "Spinal Stenosis"],
        "General Medicine": ["Diabetes Mellitus", "Hypertension", "Urinary Tract Infection", "Sepsis"]
    }
    
    wards = ["Ward A", "Ward B", "Ward C", "ICU", "CCU"]

    start_date = datetime.now() - timedelta(days=45)
    
    # Let's generate a list of patients first
    patients_list = []
    for i in range(150):
        name = f"{random.choice(first_names)} {random.choice(last_names)}"
        age = random.randint(18, 92)
        gender = random.choice(["Male", "Female", "Other"])
        comorbidities = random.randint(0, 5)
        prior_emergencies = random.randint(0, 4)
        patients_list.append((name, age, gender, comorbidities, prior_emergencies))
        
    cursor.executemany(
        "INSERT INTO patients (name, age, gender, comorbidities_count, prior_emergencies) VALUES (?, ?, ?, ?, ?)",
        patients_list
    )
    
    # Query back patient IDs
    cursor.execute("SELECT id, comorbidities_count, prior_emergencies FROM patients")
    patients_db = cursor.fetchall()
    
    # Query back doctor IDs grouped by department
    cursor.execute("SELECT id, department FROM doctors WHERE status = 'On Duty'")
    doctors_db = cursor.fetchall()
    docs_by_dept = {}
    for doc in doctors_db:
        dept = doc["department"]
        if dept not in docs_by_dept:
            docs_by_dept[dept] = []
        docs_by_dept[dept].append(doc["id"])

    # Create Historical Admissions (Discharged Patients)
    admissions_list = []
    
    # We want to distribute historical admissions over the last 45 days
    # To simulate peak times and trends:
    # - More admissions on Mondays/Tuesdays
    # - Seasonal effects / random fluctuations
    current_time = datetime.now()
    
    # We will generate about 180 admissions in total
    for i in range(180):
        # Pick a random patient
        p = random.choice(patients_db)
        p_id, p_com, p_emerg = p["id"], p["comorbidities_count"], p["prior_emergencies"]
        
        # Pick a random department
        dept = random.choice(list(diagnoses.keys()))
        diagnosis = random.choice(diagnoses[dept])
        
        # Get doctor in that department
        doc_id = random.choice(docs_by_dept.get(dept, docs_by_dept["General Medicine"]))
        
        # Determine admission date in the past
        days_ago = random.randint(3, 44)
        hour = random.randint(0, 23)
        minute = random.randint(0, 59)
        
        # Introduce patterns: peaks around 10 AM - 12 PM and 2 PM - 6 PM
        if random.random() < 0.6:
            hour = random.choice([9, 10, 11, 14, 15, 16, 17])
            
        admit_dt = start_date + timedelta(days=44 - days_ago, hours=hour, minutes=minute)
        
        # Ensure it is before now
        if admit_dt >= current_time:
            continue
            
        admission_date_str = admit_dt.isoformat()
        
        # Determine treatment duration (1 to 14 days)
        treatment_duration = random.randint(2, 10)
        # Severity effects length of stay
        severity = random.choice(["Low", "Moderate", "High"])
        if severity == "High":
            treatment_duration += random.randint(3, 8)
        elif severity == "Low":
            treatment_duration = max(1, treatment_duration - 2)
            
        discharge_dt = admit_dt + timedelta(days=treatment_duration, hours=random.randint(-4, 4))
        
        # If discharge date is in the future, we treat them as active (still admitted)
        if discharge_dt >= current_time:
            status = "Admitted"
            discharge_date_str = None
            treatment_duration_val = None
        else:
            status = "Discharged"
            discharge_date_str = discharge_dt.isoformat()
            treatment_duration_val = treatment_duration
            
        admission_type = random.choice(["Emergency", "Planned", "Referral"])
        is_emergency = admission_type == "Emergency"
        
        # Ward distribution (emergency -> ICU/CCU/Ward A; others -> Ward B/Ward C)
        if is_emergency and random.random() < 0.4:
            ward = random.choice(["ICU", "CCU"])
        else:
            ward = random.choice(["Ward A", "Ward B", "Ward C"])
            
        # Wait time (longer on high load or emergency)
        wait_time = random.randint(15, 240)
        if is_emergency:
            wait_time = random.randint(5, 60) # Emergencies are fast-tracked
            
        # Calculate LACE
        # Use actual treatment duration if discharged, else estimate 5 days for LACE projection
        lace_los = treatment_duration if treatment_duration_val is not None else 5
        lace_score, readmission_risk = calculate_lace(lace_los, is_emergency, p_com, p_emerg)
        
        admissions_list.append((
            p_id, doc_id, admission_date_str, discharge_date_str, 
            admission_type, severity, ward, wait_time, 
            treatment_duration_val, diagnosis, status, lace_score, readmission_risk
        ))

    # Add Active Admissions explicitly to guarantee there are patients in beds right now
    # We want about 35-45 active admissions
    active_count = 42
    active_patients = random.sample(patients_db, active_count)
    for p in active_patients:
        p_id, p_com, p_emerg = p["id"], p["comorbidities_count"], p["prior_emergencies"]
        
        dept = random.choice(list(diagnoses.keys()))
        diagnosis = random.choice(diagnoses[dept])
        doc_id = random.choice(docs_by_dept.get(dept, docs_by_dept["General Medicine"]))
        
        # Admissions within the last 5 days
        days_ago = random.randint(0, 4)
        hour = random.randint(8, 20)
        admit_dt = current_time - timedelta(days=days_ago, hours=hour)
        admission_date_str = admit_dt.isoformat()
        
        admission_type = random.choice(["Emergency", "Planned", "Referral"])
        is_emergency = admission_type == "Emergency"
        severity = random.choice(["Low", "Moderate", "High"])
        
        if is_emergency and random.random() < 0.30:
            ward = random.choice(["ICU", "CCU"])
        else:
            ward = random.choice(["Ward A", "Ward B", "Ward C"])
            
        wait_time = random.randint(15, 180)
        if is_emergency:
            wait_time = random.randint(5, 45)
            
        lace_score, readmission_risk = calculate_lace(5, is_emergency, p_com, p_emerg)
        
        admissions_list.append((
            p_id, doc_id, admission_date_str, None, 
            admission_type, severity, ward, wait_time, 
            None, diagnosis, "Admitted", lace_score, readmission_risk
        ))

    cursor.executemany(
        """INSERT INTO admissions (
            patient_id, doctor_id, admission_date, discharge_date, 
            admission_type, severity, ward, wait_time, 
            treatment_duration, diagnosis, status, lace_score, readmission_risk
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        admissions_list
    )

    # Seed Alerts
    alerts_seed = [
        ((current_time - timedelta(hours=3)).isoformat(), "Occupancy", "ICU is near capacity (80% occupancy threshold exceeded).", "Active"),
        ((current_time - timedelta(hours=1)).isoformat(), "Wait Time", "Emergency Department average wait times exceeded 45 minutes.", "Active"),
        ((current_time - timedelta(days=2)).isoformat(), "Occupancy", "Ward B capacity reached 100%. Patients redirected to Ward C.", "Resolved"),
        ((current_time - timedelta(days=4)).isoformat(), "Workload", "Dr. Sarah Jenkins workload exceeded limit (8 active patients).", "Resolved")
    ]
    cursor.executemany(
        "INSERT INTO alerts (timestamp, type, message, status) VALUES (?, ?, ?, ?)",
        alerts_seed
    )

    # Seed Report Logs
    report_logs_seed = [
        ((current_time - timedelta(days=1)).replace(hour=23, minute=59).isoformat(), "Daily", '{"admissions": 14, "discharges": 11, "avg_wait_time": 42, "avg_stay": 5.2, "occupancy_rate": 78}'),
        ((current_time - timedelta(days=2)).replace(hour=23, minute=59).isoformat(), "Daily", '{"admissions": 18, "discharges": 15, "avg_wait_time": 48, "avg_stay": 4.9, "occupancy_rate": 81}'),
        ((current_time - timedelta(days=3)).replace(hour=23, minute=59).isoformat(), "Daily", '{"admissions": 9, "discharges": 12, "avg_wait_time": 35, "avg_stay": 5.6, "occupancy_rate": 75}')
    ]
    cursor.executemany(
        "INSERT INTO report_logs (timestamp, report_type, summary_data) VALUES (?, ?, ?)",
        report_logs_seed
    )

    conn.commit()
    conn.close()
    print("Database successfully initialized and seeded.")

if __name__ == "__main__":
    init_db(force=True)
