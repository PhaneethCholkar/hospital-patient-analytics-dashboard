import os
import sqlite3
import json
import math
from datetime import datetime, timedelta
from flask import Flask, request, jsonify, render_template

import database

app = Flask(
    __name__,
    template_folder='templates',
    static_folder='static',
    static_url_path='/static'
)

TOTAL_BEDS = 60

# Ensure database exists and is seeded
database.init_db(force=False)

def get_db():
    conn = sqlite3.connect(database.DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn

# Holt's Double Exponential Smoothing for 14-day Forecasting
def calculate_forecast(history, forecast_horizon=14):
    if len(history) < 2:
        # Not enough history, return flat line based on average or zero
        avg = sum(history) / len(history) if history else 0
        return [round(avg, 1)] * forecast_horizon

    alpha = 0.3
    beta = 0.2

    # Initial level (s) and trend (b)
    s = [history[0]]
    b = [history[1] - history[0]]

    for i in range(1, len(history)):
        # Level equation
        level = alpha * history[i] + (1 - alpha) * (s[-1] + b[-1])
        # Trend equation
        trend = beta * (level - s[-1]) + (1 - beta) * b[-1]
        
        s.append(level)
        b.append(trend)

    # Forecast
    forecast = []
    last_s = s[-1]
    last_b = b[-1]
    for h in range(1, forecast_horizon + 1):
        val = last_s + h * last_b
        # Occupancy can't be negative, and caps at reasonable range
        val = max(0.0, val)
        forecast.append(round(val, 1))

    return forecast

# Helper to verify and check occupancy alerts
def check_occupancy_alerts(conn):
    cursor = conn.cursor()
    # Calculate active patients
    cursor.execute("SELECT COUNT(*) FROM admissions WHERE status = 'Admitted'")
    active_count = cursor.fetchone()[0]
    occupancy_rate = (active_count / TOTAL_BEDS) * 100
    
    now_str = datetime.now().isoformat()
    
    if occupancy_rate >= 90:
        # Check if alert already exists in last 6 hours
        six_hours_ago = (datetime.now() - timedelta(hours=6)).isoformat()
        cursor.execute(
            "SELECT COUNT(*) FROM alerts WHERE type = 'Occupancy' AND status = 'Active' AND timestamp > ?", 
            (six_hours_ago,)
        )
        if cursor.fetchone()[0] == 0:
            cursor.execute(
                "INSERT INTO alerts (timestamp, type, message, status) VALUES (?, ?, ?, ?)",
                (now_str, 'Occupancy', f'CRITICAL: Hospital occupancy has reached {occupancy_rate:.1f}% ({active_count}/{TOTAL_BEDS} beds occupied). Wards near capacity.', 'Active')
            )
            conn.commit()
    elif occupancy_rate >= 80:
        six_hours_ago = (datetime.now() - timedelta(hours=6)).isoformat()
        cursor.execute(
            "SELECT COUNT(*) FROM alerts WHERE type = 'Occupancy' AND message LIKE '%exceeded%' AND timestamp > ?", 
            (six_hours_ago,)
        )
        if cursor.fetchone()[0] == 0:
            cursor.execute(
                "INSERT INTO alerts (timestamp, type, message, status) VALUES (?, ?, ?, ?)",
                (now_str, 'Occupancy', f'WARNING: High hospital occupancy of {occupancy_rate:.1f}% ({active_count}/{TOTAL_BEDS} beds). Emergency protocol initialized.', 'Active')
            )
            conn.commit()

@app.route('/')
def index():
    return render_template('index.html')

# 1. API: Dashboard Summary metrics
@app.route('/api/dashboard/summary', methods=['GET'])
def get_summary():
    conn = get_db()
    cursor = conn.cursor()
    
    # Check for active occupancy alerts before sending summary
    check_occupancy_alerts(conn)
    
    try:
        # Active admissions
        cursor.execute("SELECT COUNT(*) FROM admissions WHERE status = 'Admitted'")
        active_patients = cursor.fetchone()[0]
        
        # Bed occupancy rate
        occupancy_rate = round((active_patients / TOTAL_BEDS) * 100, 1)
        
        # Avg wait time (last 30 days)
        cursor.execute("SELECT AVG(wait_time) FROM admissions WHERE admission_date >= date('now', '-30 days')")
        avg_wait = cursor.fetchone()[0]
        avg_wait = round(avg_wait, 1) if avg_wait else 0.0
        
        # Average treatment duration (all historical discharged)
        cursor.execute("SELECT AVG(treatment_duration) FROM admissions WHERE status = 'Discharged'")
        avg_stay = cursor.fetchone()[0]
        avg_stay = round(avg_stay, 1) if avg_stay else 0.0
        
        # Emergency rate (percentage of active patients who were emergencies)
        cursor.execute("SELECT COUNT(*) FROM admissions WHERE status = 'Admitted' AND admission_type = 'Emergency'")
        active_emergencies = cursor.fetchone()[0]
        emergency_rate = round((active_emergencies / active_patients * 100), 1) if active_patients > 0 else 0.0
        
        # Active Alerts
        cursor.execute("SELECT id, timestamp, type, message, status FROM alerts WHERE status = 'Active' ORDER BY timestamp DESC")
        active_alerts = [dict(row) for row in cursor.fetchall()]
        
        # Doctors on Duty / total
        cursor.execute("SELECT COUNT(*) FROM doctors")
        total_docs = cursor.fetchone()[0]
        cursor.execute("SELECT COUNT(*) FROM doctors WHERE status = 'On Duty'")
        on_duty_docs = cursor.fetchone()[0]
        
        return jsonify({
            "status": "success",
            "active_patients": active_patients,
            "total_beds": TOTAL_BEDS,
            "occupancy_rate": occupancy_rate,
            "avg_wait_time": avg_wait,
            "avg_stay": avg_stay,
            "emergency_rate": emergency_rate,
            "active_alerts": active_alerts,
            "on_duty_docs": on_duty_docs,
            "total_docs": total_docs
        })
    except Exception as e:
        return jsonify({"status": "error", "message": str(e)}), 500
    finally:
        conn.close()

# 2. API: Admissions trends + 14-day Forecast
@app.route('/api/dashboard/admissions', methods=['GET'])
def get_admissions_trends():
    conn = get_db()
    cursor = conn.cursor()
    try:
        # Group historical admissions by day for the last 30 days
        # We fill missing days in python to ensure continuity
        cursor.execute("""
            SELECT date(admission_date) as day, COUNT(*) as count 
            FROM admissions 
            WHERE admission_date >= date('now', '-30 days')
            GROUP BY day
            ORDER BY day ASC
        """)
        rows = cursor.fetchall()
        
        # Create continuous list of last 30 days
        end_date = datetime.now().date()
        start_date = end_date - timedelta(days=29)
        
        db_data = {row['day']: row['count'] for row in rows}
        
        history_points = []
        history_counts = []
        current_date = start_date
        
        while current_date <= end_date:
            date_str = current_date.strftime('%Y-%m-%d')
            cnt = db_data.get(date_str, 0)
            history_points.append({"date": date_str, "admissions": cnt, "type": "Historical"})
            history_counts.append(cnt)
            current_date += timedelta(days=1)
            
        # Calculate 14-day forecast using Holt's Linear Trend
        forecast_counts = calculate_forecast(history_counts, 14)
        
        # Build forecast timeline starting tomorrow
        forecast_points = []
        forecast_start = end_date + timedelta(days=1)
        for i, val in enumerate(forecast_counts):
            f_date_str = (forecast_start + timedelta(days=i)).strftime('%Y-%m-%d')
            # For overlay on the same chart, we'll return both historical and forecasted
            forecast_points.append({"date": f_date_str, "forecast": val, "type": "Forecast"})
            
        return jsonify({
            "status": "success",
            "history": history_points,
            "forecast": forecast_points
        })
    except Exception as e:
        return jsonify({"status": "error", "message": str(e)}), 500
    finally:
        conn.close()

# 3. API: Disease Distribution (Admitted Patients)
@app.route('/api/dashboard/diseases', methods=['GET'])
def get_disease_distribution():
    conn = get_db()
    cursor = conn.cursor()
    try:
        cursor.execute("""
            SELECT diagnosis, COUNT(*) as count 
            FROM admissions 
            WHERE status = 'Admitted'
            GROUP BY diagnosis
            ORDER BY count DESC
        """)
        diseases = [dict(row) for row in cursor.fetchall()]
        return jsonify({"status": "success", "diseases": diseases})
    except Exception as e:
        return jsonify({"status": "error", "message": str(e)}), 500
    finally:
        conn.close()

# 4. API: Ward Occupancy
@app.route('/api/dashboard/wards', methods=['GET'])
def get_ward_occupancy():
    conn = get_db()
    cursor = conn.cursor()
    try:
        cursor.execute("""
            SELECT ward, COUNT(*) as count 
            FROM admissions 
            WHERE status = 'Admitted'
            GROUP BY ward
            ORDER BY ward ASC
        """)
        wards = [dict(row) for row in cursor.fetchall()]
        
        # Max capacity per ward (mock assumptions)
        # Ward A: 15, Ward B: 15, Ward C: 15, ICU: 8, CCU: 7 (Total 60)
        ward_capacities = {"Ward A": 15, "Ward B": 15, "Ward C": 15, "ICU": 8, "CCU": 7}
        
        detailed_wards = []
        for w in wards:
            name = w["ward"]
            cnt = w["count"]
            cap = ward_capacities.get(name, 15)
            detailed_wards.append({
                "ward": name,
                "occupied": cnt,
                "capacity": cap,
                "utilization": round((cnt / cap) * 100, 1)
            })
            
        # Add any ward that has 0 occupied
        for name, cap in ward_capacities.items():
            if not any(dw["ward"] == name for dw in detailed_wards):
                detailed_wards.append({
                    "ward": name,
                    "occupied": 0,
                    "capacity": cap,
                    "utilization": 0.0
                })
                
        # Sort Wards back to A, B, C, ICU, CCU
        detailed_wards.sort(key=lambda x: x["ward"])
        
        return jsonify({"status": "success", "wards": detailed_wards})
    except Exception as e:
        return jsonify({"status": "error", "message": str(e)}), 500
    finally:
        conn.close()

# 5. API: Doctor Workload
@app.route('/api/dashboard/doctors', methods=['GET'])
def get_doctor_workload():
    conn = get_db()
    cursor = conn.cursor()
    try:
        cursor.execute("""
            SELECT d.id, d.name, d.specialization, d.department, d.status,
                   COUNT(a.id) as active_patients
            FROM doctors d
            LEFT JOIN admissions a ON d.id = a.doctor_id AND a.status = 'Admitted'
            GROUP BY d.id
            ORDER BY active_patients DESC
        """)
        doctors = [dict(row) for row in cursor.fetchall()]
        return jsonify({"status": "success", "doctors": doctors})
    except Exception as e:
        return jsonify({"status": "error", "message": str(e)}), 500
    finally:
        conn.close()

# 6. API: Patient Directory with Filters & Pagination
@app.route('/api/patients', methods=['GET'])
def get_patients():
    conn = get_db()
    cursor = conn.cursor()
    search = request.args.get('search', '')
    ward = request.args.get('ward', '')
    risk = request.args.get('risk', '')
    status = request.args.get('status', '') # Admitted or Discharged or empty

    query = """
        SELECT p.id as patient_id, p.name, p.age, p.gender, p.comorbidities_count, p.prior_emergencies,
               a.id as admission_id, a.admission_date, a.discharge_date, a.admission_type, a.severity,
               a.ward, a.wait_time, a.treatment_duration, a.diagnosis, a.status as admission_status,
               a.lace_score, a.readmission_risk, d.name as doctor_name
        FROM patients p
        LEFT JOIN admissions a ON p.id = a.patient_id
        LEFT JOIN doctors d ON a.doctor_id = d.id
        WHERE 1=1
    """
    params = []
    
    if search:
        query += " AND (p.name LIKE ? OR a.diagnosis LIKE ?)"
        params.extend([f'%{search}%', f'%{search}%'])
    if ward:
        query += " AND a.ward = ?"
        params.append(ward)
    if risk:
        query += " AND a.readmission_risk = ?"
        params.append(risk)
    if status:
        query += " AND a.status = ?"
        params.append(status)
        
    query += " ORDER BY a.admission_date DESC LIMIT 100"
    
    try:
        cursor.execute(query, params)
        patients = [dict(row) for row in cursor.fetchall()]
        return jsonify({"status": "success", "patients": patients})
    except Exception as e:
        return jsonify({"status": "error", "message": str(e)}), 500
    finally:
        conn.close()

# 7. API: Admit a Patient (inserts into patients & admissions)
@app.route('/api/patients/admit', methods=['POST'])
def admit_patient():
    data = request.json
    if not data:
        return jsonify({"status": "error", "message": "Missing JSON request body"}), 400
        
    required_fields = ['name', 'age', 'gender', 'comorbidities_count', 'prior_emergencies', 
                       'doctor_id', 'admission_type', 'severity', 'ward', 'wait_time', 'diagnosis']
    for f in required_fields:
        if f not in data:
            return jsonify({"status": "error", "message": f"Missing required field: {f}"}), 400
            
    conn = get_db()
    cursor = conn.cursor()
    try:
        # Check if patient exists, else create
        cursor.execute("SELECT id FROM patients WHERE name = ? AND age = ?", (data['name'], data['age']))
        row = cursor.fetchone()
        
        if row:
            patient_id = row['id']
            # Update patient comorbidities and prior emergency visit records
            cursor.execute(
                "UPDATE patients SET comorbidities_count = ?, prior_emergencies = ? WHERE id = ?",
                (data['comorbidities_count'], data['prior_emergencies'], patient_id)
            )
        else:
            cursor.execute(
                "INSERT INTO patients (name, age, gender, comorbidities_count, prior_emergencies) VALUES (?, ?, ?, ?, ?)",
                (data['name'], data['age'], data['gender'], data['comorbidities_count'], data['prior_emergencies'])
            )
            patient_id = cursor.lastrowid

        # Calculate LACE score
        # Assume length of stay is estimated at 5 days for a new admission readmission assessment
        lace_score, risk_lvl = database.calculate_lace(
            length_of_stay=5, 
            is_emergency=(data['admission_type'] == 'Emergency'), 
            comorbidities_count=data['comorbidities_count'], 
            prior_emergencies=data['prior_emergencies']
        )
        
        admission_date_str = datetime.now().isoformat()
        
        cursor.execute(
            """INSERT INTO admissions (
                patient_id, doctor_id, admission_date, discharge_date, 
                admission_type, severity, ward, wait_time, 
                treatment_duration, diagnosis, status, lace_score, readmission_risk
            ) VALUES (?, ?, ?, NULL, ?, ?, ?, ?, NULL, ?, 'Admitted', ?, ?)""",
            (
                patient_id, data['doctor_id'], admission_date_str,
                data['admission_type'], data['severity'], data['ward'], data['wait_time'],
                data['diagnosis'], lace_score, risk_lvl
            )
        )
        conn.commit()
        
        # Trigger check for high occupancy alert
        check_occupancy_alerts(conn)
        
        return jsonify({"status": "success", "message": "Patient successfully admitted.", "patient_id": patient_id})
    except Exception as e:
        conn.rollback()
        return jsonify({"status": "error", "message": str(e)}), 500
    finally:
        conn.close()

# 8. API: Discharge a Patient
@app.route('/api/patients/discharge', methods=['POST'])
def discharge_patient():
    data = request.json
    if not data or 'admission_id' not in data:
        return jsonify({"status": "error", "message": "Missing admission_id"}), 400
        
    admission_id = data['admission_id']
    conn = get_db()
    cursor = conn.cursor()
    try:
        # Get admission details and patient details to calculate final LACE score
        cursor.execute("""
            SELECT a.admission_date, a.admission_type, p.comorbidities_count, p.prior_emergencies 
            FROM admissions a
            JOIN patients p ON a.patient_id = p.id
            WHERE a.id = ?
        """, (admission_id,))
        row = cursor.fetchone()
        
        if not row:
            return jsonify({"status": "error", "message": "Admission record not found"}), 404
            
        admit_dt = datetime.fromisoformat(row['admission_date'])
        discharge_dt = datetime.now()
        
        # Calculate duration in days (minimum 1 day)
        delta = discharge_dt - admit_dt
        treatment_duration = max(1, math.ceil(delta.total_seconds() / (24 * 3600)))
        
        # Recalculate final LACE score using actual duration
        is_emergency = row['admission_type'] == 'Emergency'
        lace_score, risk_lvl = database.calculate_lace(
            length_of_stay=treatment_duration,
            is_emergency=is_emergency,
            comorbidities_count=row['comorbidities_count'],
            prior_emergencies=row['prior_emergencies']
        )
        
        # Update Admission row
        cursor.execute(
            """UPDATE admissions 
               SET discharge_date = ?, treatment_duration = ?, status = 'Discharged', 
                   lace_score = ?, readmission_risk = ?
               WHERE id = ?""",
            (discharge_dt.isoformat(), treatment_duration, lace_score, risk_lvl, admission_id)
        )
        conn.commit()
        return jsonify({
            "status": "success", 
            "message": "Patient discharged successfully",
            "treatment_duration": treatment_duration,
            "lace_score": lace_score,
            "readmission_risk": risk_lvl
        })
    except Exception as e:
        conn.rollback()
        return jsonify({"status": "error", "message": str(e)}), 500
    finally:
        conn.close()

# 9. API: Generate Daily Report & save to logs
@app.route('/api/reports/generate', methods=['GET'])
def generate_report():
    conn = get_db()
    cursor = conn.cursor()
    try:
        # Retrieve stats from database
        cursor.execute("SELECT COUNT(*) FROM admissions WHERE status = 'Admitted'")
        active_count = cursor.fetchone()[0]
        
        # Admissions today
        cursor.execute("SELECT COUNT(*) FROM admissions WHERE date(admission_date) = date('now')")
        admissions_today = cursor.fetchone()[0]
        
        # Discharges today
        cursor.execute("SELECT COUNT(*) FROM admissions WHERE date(discharge_date) = date('now')")
        discharges_today = cursor.fetchone()[0]
        
        # Average wait times today
        cursor.execute("SELECT AVG(wait_time) FROM admissions WHERE date(admission_date) = date('now')")
        avg_wait = cursor.fetchone()[0]
        avg_wait = round(avg_wait, 1) if avg_wait else 0.0
        
        # ICU occupancy
        cursor.execute("SELECT COUNT(*) FROM admissions WHERE status = 'Admitted' AND ward = 'ICU'")
        icu_occupied = cursor.fetchone()[0]
        
        summary_data = {
            "admissions": admissions_today,
            "discharges": discharges_today,
            "avg_wait_time": avg_wait,
            "avg_stay": 4.8, # Static estimate for mock log
            "occupancy_rate": round((active_count / TOTAL_BEDS) * 100, 1),
            "icu_occupancy": icu_occupied
        }
        
        # Log report
        now_str = datetime.now().isoformat()
        cursor.execute(
            "INSERT INTO report_logs (timestamp, report_type, summary_data) VALUES (?, ?, ?)",
            (now_str, "Daily", json.dumps(summary_data))
        )
        conn.commit()
        
        return jsonify({
            "status": "success",
            "report": {
                "timestamp": now_str,
                "report_type": "Daily Operations Report",
                "summary": summary_data
            }
        })
    except Exception as e:
        return jsonify({"status": "error", "message": str(e)}), 500
    finally:
        conn.close()

# 10. API: Interactive SQL Runner (Restricted to SELECT queries for security)
@app.route('/api/sql/query', methods=['POST'])
def run_sql():
    data = request.json
    if not data or 'query' not in data:
        return jsonify({"status": "error", "message": "Missing 'query' property"}), 400
        
    query = data['query'].strip()
    
    # Read-only check: enforce SELECT queries to protect database integrity
    # We allow WITH queries (Common Table Expressions) and SELECTs
    query_upper = query.upper()
    if not (query_upper.startswith("SELECT") or query_upper.startswith("WITH") or query_upper.startswith("EXPLAIN")):
        return jsonify({
            "status": "error", 
            "message": "Security Restriction: Only read-only queries (SELECT, WITH, EXPLAIN) are permitted via this console."
        }), 403
        
    conn = get_db()
    cursor = conn.cursor()
    try:
        cursor.execute(query)
        columns = [desc[0] for desc in cursor.description] if cursor.description else []
        rows = cursor.fetchall()
        
        # Convert sqlite3.Row rows into normal lists
        formatted_rows = []
        for row in rows:
            formatted_rows.append(list(row))
            
        return jsonify({
            "status": "success",
            "columns": columns,
            "rows": formatted_rows,
            "row_count": len(formatted_rows)
        })
    except Exception as e:
        return jsonify({"status": "error", "message": str(e)}), 400
    finally:
        conn.close()

# 11. API: Manage alert logs (resolve alerts)
@app.route('/api/alerts/resolve', methods=['POST'])
def resolve_alert():
    data = request.json
    if not data or 'alert_id' not in data:
        return jsonify({"status": "error", "message": "Missing alert_id"}), 400
        
    alert_id = data['alert_id']
    conn = get_db()
    cursor = conn.cursor()
    try:
        cursor.execute("UPDATE alerts SET status = 'Resolved' WHERE id = ?", (alert_id,))
        conn.commit()
        return jsonify({"status": "success", "message": "Alert resolved successfully"})
    except Exception as e:
        conn.rollback()
        return jsonify({"status": "error", "message": str(e)}), 500
    finally:
        conn.close()

# 12. API: Reset Database Seed
@app.route('/api/database/reset', methods=['POST'])
def reset_database():
    try:
        database.init_db(force=True)
        return jsonify({"status": "success", "message": "Database reset and seeded successfully."})
    except Exception as e:
        return jsonify({"status": "error", "message": str(e)}), 500

if __name__ == '__main__':
    print("Starting Hospital Patient Analytics Server on http://localhost:5000")
    app.run(debug=True, port=5000)
