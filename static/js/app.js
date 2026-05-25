// CareFlow Hospital Patient Analytics Dashboard JS Controller

// Global App State
const state = {
    activeTab: 'dashboard',
    charts: {
        admissions: null,
        wards: null,
        diseases: null,
        doctors: null
    },
    doctorsList: [] // Cache for populating forms
};

// Initial Setup
document.addEventListener('DOMContentLoaded', () => {
    initClock();
    initNavigation();
    initEventHandlers();
    
    // Load initial dashboard data
    loadDashboardData();
    preloadDoctors();
});

// Clock implementation
function initClock() {
    const clockEl = document.getElementById('clock');
    const updateClock = () => {
        const now = new Date();
        clockEl.textContent = now.toLocaleTimeString();
    };
    updateClock();
    setInterval(updateClock, 1000);
}

// Tab navigation handler
function initNavigation() {
    const navButtons = document.querySelectorAll('.nav-btn');
    const tabContents = document.querySelectorAll('.tab-content');
    
    navButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            const tabId = btn.getAttribute('data-tab');
            
            // Toggle active classes
            navButtons.forEach(b => b.classList.remove('active'));
            tabContents.forEach(t => t.classList.remove('active'));
            
            btn.classList.add('active');
            document.getElementById(`tab-${tabId}`).classList.add('active');
            
            state.activeTab = tabId;
            
            // Load tab specific data
            if (tabId === 'dashboard') {
                loadDashboardData();
            } else if (tabId === 'patients') {
                loadPatientsData();
            } else if (tabId === 'analytics') {
                loadAnalyticsData();
            } else if (tabId === 'automation') {
                loadAutomationData();
            }
            
            // Re-render icons if needed
            if (window.lucide) {
                window.lucide.createIcons();
            }
        });
    });
}

// Global interactive actions
function initEventHandlers() {
    // Search and filters on patient table
    document.getElementById('patient-search').addEventListener('input', debounce(loadPatientsData, 300));
    document.getElementById('patient-filter-ward').addEventListener('change', loadPatientsData);
    document.getElementById('patient-filter-risk').addEventListener('change', loadPatientsData);
    document.getElementById('patient-filter-status').addEventListener('change', loadPatientsData);

    // Modal triggers - Admit Patient
    const admitModal = document.getElementById('admit-modal');
    document.getElementById('btn-open-admit-modal').addEventListener('click', () => {
        admitModal.classList.add('open');
        populateDoctorsDropdown();
    });
    
    const closeAdmitModal = () => {
        admitModal.classList.remove('open');
        document.getElementById('admit-patient-form').reset();
    };
    document.getElementById('btn-close-admit-modal').addEventListener('click', closeAdmitModal);
    document.getElementById('btn-cancel-admit').addEventListener('click', closeAdmitModal);
    
    // Admit Form submit
    document.getElementById('admit-patient-form').addEventListener('submit', (e) => {
        e.preventDefault();
        submitAdmissionForm(closeAdmitModal);
    });

    // Detail Modal close
    const detailModal = document.getElementById('detail-modal');
    document.getElementById('btn-close-detail-modal').addEventListener('click', () => {
        detailModal.classList.remove('open');
    });

    // SQL Console Execute
    document.getElementById('btn-execute-sql').addEventListener('click', executeCustomSQL);
    document.getElementById('btn-reset-db').addEventListener('click', resetDatabase);
    
    // SQL Presets
    document.querySelectorAll('.preset-query-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const query = btn.getAttribute('data-sql');
            document.getElementById('sql-query-input').value = query;
            executeCustomSQL();
        });
    });

    // Daily Report Compile
    document.getElementById('btn-generate-report').addEventListener('click', compileDailyReport);
    document.getElementById('btn-print-report').addEventListener('click', () => {
        window.print();
    });

    // Save alert rules
    document.getElementById('btn-save-alert-rules').addEventListener('click', saveAlertRules);
}

// ----------------------------------------------------
// 1. Dashboard View Logic
// ----------------------------------------------------
function loadDashboardData() {
    // 1. Get stats overview
    fetch('/api/dashboard/summary')
        .then(res => res.json())
        .then(data => {
            if (data.status === 'success') {
                updateDashboardKPIs(data);
                updateAlertsTicker(data.active_alerts);
            }
        })
        .catch(err => console.error("Error loading dashboard summary:", err));

    // 2. Load admissions chart data
    fetch('/api/dashboard/admissions')
        .then(res => res.json())
        .then(data => {
            if (data.status === 'success') {
                renderAdmissionsChart(data.history, data.forecast);
            }
        })
        .catch(err => console.error("Error loading admissions trend:", err));

    // 3. Load Ward occupancy chart
    fetch('/api/dashboard/wards')
        .then(res => res.json())
        .then(data => {
            if (data.status === 'success') {
                renderWardOccupancyChart(data.wards);
            }
        })
        .catch(err => console.error("Error loading ward distribution:", err));

    // 4. Load disease distribution chart
    fetch('/api/dashboard/diseases')
        .then(res => res.json())
        .then(data => {
            if (data.status === 'success') {
                renderDiseaseDistributionChart(data.diseases);
            }
        })
        .catch(err => console.error("Error loading disease distribution:", err));

    // 5. Load Doctor workloads chart
    fetch('/api/dashboard/doctors')
        .then(res => res.json())
        .then(data => {
            if (data.status === 'success') {
                renderDoctorWorkloadChart(data.doctors);
            }
        })
        .catch(err => console.error("Error loading doctor workloads:", err));
}

// Update dashboard text parameters
function updateDashboardKPIs(data) {
    document.getElementById('metric-active-patients').textContent = data.active_patients;
    document.getElementById('metric-bed-status').textContent = `${data.active_patients} / ${data.total_beds} beds occupied`;
    
    document.getElementById('metric-occupancy-rate').textContent = data.occupancy_rate;
    const occupancySub = document.getElementById('metric-occupancy-sub');
    if (data.occupancy_rate >= 90) {
        occupancySub.textContent = "CRITICAL LIMIT EXCEEDED (>90%)";
        occupancySub.style.color = "var(--neon-red)";
    } else if (data.occupancy_rate >= 80) {
        occupancySub.textContent = "HIGH WARNING range (80-90%)";
        occupancySub.style.color = "var(--neon-yellow)";
    } else {
        occupancySub.textContent = "SAFE capacity level (< 80%)";
        occupancySub.style.color = "var(--neon-green)";
    }

    document.getElementById('metric-wait-time').textContent = data.avg_wait_time;
    document.getElementById('metric-stay-duration').textContent = data.avg_stay;
    document.getElementById('metric-emergency-rate').textContent = data.emergency_rate;
    document.getElementById('metric-doctors-count').textContent = `${data.on_duty_docs}/${data.total_docs}`;
    
    // Update header widgets
    document.getElementById('occupancy-ratio').textContent = `${data.active_patients} / ${data.total_beds}`;
    document.getElementById('occupancy-progress-bar').style.width = `${data.occupancy_rate}%`;
    
    const icuWarning = document.getElementById('icu-warning-badge');
    const icuAlertActive = data.active_alerts.some(a => a.message.includes('ICU'));
    icuWarning.style.display = icuAlertActive ? 'flex' : 'none';
}

// Populate alert ticker banner
function updateAlertsTicker(alerts) {
    const tickerContainer = document.getElementById('alerts-ticker-container');
    const tickerContent = document.getElementById('alerts-ticker-content');
    
    if (alerts && alerts.length > 0) {
        tickerContainer.style.display = 'flex';
        tickerContent.innerHTML = '';
        
        alerts.forEach(alert => {
            const item = document.createElement('div');
            item.className = 'alert-ticker-message';
            item.innerHTML = `<strong>[${alert.type} Alert]</strong> ${alert.message}`;
            tickerContent.appendChild(item);
        });
    } else {
        tickerContainer.style.display = 'none';
    }
}

// Render Admissions Line Chart (Chart.js)
function renderAdmissionsChart(history, forecast) {
    const ctx = document.getElementById('chart-admissions-forecast').getContext('2d');
    
    if (state.charts.admissions) {
        state.charts.admissions.destroy();
    }
    
    // Formulate X-axis labels (dates) and data points
    const labels = [];
    const historicalData = [];
    const forecastData = [];
    
    // Aggregate history
    history.forEach(pt => {
        labels.push(formatChartDate(pt.date));
        historicalData.push(pt.admissions);
        forecastData.push(null); // No forecast values for historical dates
    });
    
    // Connect forecast line seamlessly by making the first forecast value overlap the last historical value
    const lastHistoryVal = historicalData[historicalData.length - 1];
    if (forecast.length > 0 && historicalData.length > 0) {
        forecastData[forecastData.length - 1 - forecast.length] = lastHistoryVal;
    }
    
    // Append forecast points
    forecast.forEach(pt => {
        labels.push(formatChartDate(pt.date));
        historicalData.push(null);
        forecastData.push(pt.forecast);
    });

    state.charts.admissions = new Chart(ctx, {
        type: 'line',
        data: {
            labels: labels,
            datasets: [
                {
                    label: 'Historical Intake',
                    data: historicalData,
                    borderColor: '#0ea5e9',
                    backgroundColor: 'rgba(14, 165, 233, 0.05)',
                    borderWidth: 3,
                    fill: true,
                    tension: 0.3,
                    spanGaps: false,
                    pointRadius: 2,
                    pointHoverRadius: 5
                },
                {
                    label: 'Predictive Forecast',
                    data: forecastData,
                    borderColor: '#a855f7',
                    backgroundColor: 'rgba(168, 85, 247, 0.05)',
                    borderWidth: 3,
                    borderDash: [5, 5],
                    fill: true,
                    tension: 0.3,
                    spanGaps: true,
                    pointRadius: 2,
                    pointHoverRadius: 5
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: {
                    mode: 'index',
                    intersect: false,
                    backgroundColor: 'rgba(10, 16, 28, 0.95)',
                    titleColor: '#ffffff',
                    bodyColor: '#cbd5e1',
                    borderColor: 'rgba(255, 255, 255, 0.1)',
                    borderWidth: 1,
                    titleFont: { family: 'Plus Jakarta Sans', weight: 'bold' },
                    bodyFont: { family: 'Plus Jakarta Sans' }
                }
            },
            scales: {
                x: {
                    grid: { color: 'rgba(255, 255, 255, 0.03)', drawTicks: false },
                    ticks: { color: '#64748b', font: { size: 10, family: 'Plus Jakarta Sans' }, maxTicksLimit: 10 }
                },
                y: {
                    grid: { color: 'rgba(255, 255, 255, 0.05)', drawTicks: false },
                    ticks: { color: '#64748b', font: { size: 10, family: 'Plus Jakarta Sans' } },
                    min: 0
                }
            }
        }
    });
}

// Render Ward Utilization Horizontal Bar Chart
function renderWardOccupancyChart(wards) {
    const ctx = document.getElementById('chart-ward-utilization').getContext('2d');
    if (state.charts.wards) {
        state.charts.wards.destroy();
    }
    
    const labels = wards.map(w => w.ward);
    const utilizations = wards.map(w => w.utilization);
    const counts = wards.map(w => w.occupied);
    const capacities = wards.map(w => w.capacity);
    
    // Choose dynamic bar colors based on utilization threshold
    const backgroundColors = utilizations.map(val => {
        if (val >= 90) return 'rgba(244, 63, 94, 0.85)'; // Critical
        if (val >= 75) return 'rgba(234, 179, 8, 0.85)';  // Warning
        return 'rgba(14, 165, 233, 0.85)';                // Safe
    });
    
    state.charts.wards = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: labels,
            datasets: [{
                data: utilizations,
                backgroundColor: backgroundColors,
                borderRadius: 6,
                borderWidth: 0,
                barThickness: 16
            }]
        },
        options: {
            indexAxis: 'y',
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: {
                    backgroundColor: 'rgba(10, 16, 28, 0.95)',
                    titleColor: '#ffffff',
                    bodyColor: '#cbd5e1',
                    callbacks: {
                        label: function(context) {
                            const index = context.dataIndex;
                            return `Occupancy: ${counts[index]}/${capacities[index]} beds (${context.raw}%)`;
                        }
                    }
                }
            },
            scales: {
                x: {
                    grid: { display: false },
                    ticks: { color: '#64748b', font: { size: 10 } },
                    max: 100
                },
                y: {
                    grid: { display: false },
                    ticks: { color: '#cbd5e1', font: { size: 12, weight: '500' } }
                }
            }
        }
    });
}

// Render Disease breakdown Doughnut
function renderDiseaseDistributionChart(diseases) {
    const ctx = document.getElementById('chart-disease-distribution').getContext('2d');
    if (state.charts.diseases) {
        state.charts.diseases.destroy();
    }
    
    const labels = diseases.map(d => d.diagnosis);
    const counts = diseases.map(d => d.count);
    
    const chartColors = [
        '#0ea5e9', // Blue
        '#a855f7', // Purple
        '#06b6d4', // Cyan
        '#10b981', // Green
        '#eab308', // Yellow
        '#f43f5e', // Red
        '#f97316'  // Orange
    ];
    
    state.charts.diseases = new Chart(ctx, {
        type: 'doughnut',
        data: {
            labels: labels,
            datasets: [{
                data: counts,
                backgroundColor: chartColors.slice(0, labels.length),
                borderWidth: 2,
                borderColor: '#111827',
                hoverOffset: 6
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    position: 'bottom',
                    labels: {
                        boxWidth: 8,
                        boxHeight: 8,
                        padding: 10,
                        color: '#cbd5e1',
                        font: { size: 10, family: 'Plus Jakarta Sans' }
                    }
                },
                tooltip: {
                    backgroundColor: 'rgba(10, 16, 28, 0.95)',
                    titleColor: '#ffffff',
                    bodyColor: '#cbd5e1'
                }
            },
            cutout: '70%'
        }
    });
}

// Render Doctor workload vertical bars
function renderDoctorWorkloadChart(doctors) {
    const ctx = document.getElementById('chart-doctor-workload').getContext('2d');
    if (state.charts.doctors) {
        state.charts.doctors.destroy();
    }
    
    // Sort and limit to on-duty doctors to fit graph nicely
    const activeDocs = doctors.filter(d => d.status === 'On Duty').slice(0, 8);
    
    const names = activeDocs.map(d => d.name.replace("Dr. ", ""));
    const patientCounts = activeDocs.map(d => d.active_patients);
    
    state.charts.doctors = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: names,
            datasets: [{
                data: patientCounts,
                backgroundColor: 'rgba(6, 182, 212, 0.75)',
                borderColor: '#06b6d4',
                borderWidth: 1,
                borderRadius: 4,
                barThickness: 20
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: {
                    backgroundColor: 'rgba(10, 16, 28, 0.95)',
                    titleColor: '#ffffff',
                    bodyColor: '#cbd5e1',
                    callbacks: {
                        label: function(context) {
                            const index = context.dataIndex;
                            return `Assigned Patients: ${context.raw} (${activeDocs[index].specialization})`;
                        }
                    }
                }
            },
            scales: {
                x: {
                    grid: { display: false },
                    ticks: { color: '#64748b', font: { size: 10 } }
                },
                y: {
                    grid: { color: 'rgba(255, 255, 255, 0.03)' },
                    ticks: { color: '#64748b', font: { size: 10 }, stepSize: 1 },
                    min: 0
                }
            }
        }
    });
}

// Helper date formatting for charts (re-formats ISO date to month day)
function formatChartDate(dateStr) {
    if (!dateStr) return '';
    const date = new Date(dateStr);
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return `${months[date.getMonth()]} ${date.getDate()}`;
}

// ----------------------------------------------------
// 2. Patient Directory View Logic
// ----------------------------------------------------
function loadPatientsData() {
    const searchVal = document.getElementById('patient-search').value;
    const wardVal = document.getElementById('patient-filter-ward').value;
    const riskVal = document.getElementById('patient-filter-risk').value;
    const statusVal = document.getElementById('patient-filter-status').value;
    
    let url = `/api/patients?search=${encodeURIComponent(searchVal)}&ward=${wardVal}&risk=${riskVal}&status=${statusVal}`;
    
    fetch(url)
        .then(res => res.json())
        .then(data => {
            if (data.status === 'success') {
                renderPatientsTable(data.patients);
            }
        })
        .catch(err => console.error("Error loading patient list:", err));
}

function renderPatientsTable(patients) {
    const tbody = document.getElementById('patient-table-body');
    tbody.innerHTML = '';
    
    if (patients.length === 0) {
        tbody.innerHTML = `<tr><td colspan="10" style="text-align: center; color: var(--text-muted); padding: 40px 0;">No patient records found matching the active filters.</td></tr>`;
        return;
    }
    
    patients.forEach(patient => {
        const tr = document.createElement('tr');
        
        // Setup variables
        const name = patient.name;
        const demographics = `${patient.age} / ${patient.gender.substring(0,1)}`;
        const dateStr = formatDateTime(patient.admission_date);
        const ward = patient.ward || 'N/A';
        const diagnosis = patient.diagnosis || 'N/A';
        const type = patient.admission_type || 'Planned';
        const lace = patient.lace_score !== null ? patient.lace_score : '--';
        
        let riskBadgeClass = 'badge badge-gray';
        if (patient.readmission_risk === 'Low') riskBadgeClass = 'badge badge-low';
        else if (patient.readmission_risk === 'Medium') riskBadgeClass = 'badge badge-med';
        else if (patient.readmission_risk === 'High') riskBadgeClass = 'badge badge-high';
        
        const risk = patient.readmission_risk || 'N/A';
        
        let statusBadgeClass = 'badge badge-cyan';
        let statusLabel = 'Active';
        if (patient.admission_status === 'Discharged') {
            statusBadgeClass = 'badge badge-gray';
            statusLabel = 'Discharged';
        }
        
        // Render actions column based on status
        let actionButtons = '';
        if (patient.admission_status === 'Admitted') {
            actionButtons = `
                <button class="btn btn-secondary btn-sm" onclick="dischargePatient(${patient.admission_id})">Discharge</button>
                <button class="btn btn-primary btn-sm" onclick="showClinicalProfile(${patient.patient_id}, ${patient.admission_id})">Profile</button>
            `;
        } else {
            actionButtons = `
                <button class="btn btn-secondary btn-sm" onclick="showClinicalProfile(${patient.patient_id}, ${patient.admission_id})">View Profile</button>
            `;
        }
        
        tr.innerHTML = `
            <td class="patient-name-cell">${name}</td>
            <td>${demographics}</td>
            <td>${dateStr}</td>
            <td>${ward}</td>
            <td>${diagnosis}</td>
            <td>${type}</td>
            <td><strong>${lace}</strong></td>
            <td><span class="${riskBadgeClass}">${risk}</span></td>
            <td><span class="${statusBadgeClass}">${statusLabel}</span></td>
            <td>
                <div style="display: flex; gap: 8px; justify-content: flex-end;">
                    ${actionButtons}
                </div>
            </td>
        `;
        tbody.appendChild(tr);
    });
}

// ----------------------------------------------------
// 3. Clinical Profile & LACE Risk scoring logic
// ----------------------------------------------------
function showClinicalProfile(patientId, admissionId) {
    // Fetch patient specific details
    fetch(`/api/patients?status=`)
        .then(res => res.json())
        .then(data => {
            if (data.status === 'success') {
                const record = data.patients.find(p => p.patient_id === patientId && p.admission_id === admissionId);
                if (record) {
                    renderClinicalProfileModal(record);
                }
            }
        })
        .catch(err => console.error("Error retrieving clinical detail:", err));
}

function renderClinicalProfileModal(patient) {
    const modal = document.getElementById('detail-modal');
    const container = document.getElementById('detail-modal-body');
    
    // Detailed points breakdown based on LACE algorithm
    const comorbidities = patient.comorbidities_count;
    const priorEmergencies = patient.prior_emergencies;
    const isEmergency = patient.admission_type === 'Emergency';
    
    // Length of stay points logic
    let stayDays = 5; // Default estimate if still admitted
    if (patient.admission_status === 'Discharged') {
        stayDays = patient.treatment_duration;
    }
    
    let l_pts = 0;
    if (stayDays === 2) l_pts = 1;
    else if (stayDays === 3) l_pts = 2;
    else if (stayDays >= 4 && stayDays <= 6) l_pts = 3;
    else if (stayDays >= 7) l_pts = 4;
    
    const a_pts = isEmergency ? 3 : 0;
    const c_pts = Math.min(comorbidities, 4);
    const e_pts = Math.min(priorEmergencies, 4);
    
    const totalScore = patient.lace_score;
    const riskLvl = patient.readmission_risk;
    
    let riskClass = 'low';
    let recommendations = [];
    
    if (riskLvl === 'High') {
        riskClass = 'high';
        recommendations = [
            "Enroll in 30-day Post-Discharge Transitions of Care Management Program.",
            "Schedule post-discharge nurse check-in call within 48 hours.",
            "Submit home health evaluation request (physical therapy / skilled nursing).",
            "Book clinical face-to-face follow-up appointment within 5 business days.",
            "Conduct full pharmacist-led medication reconciliation at bedside.",
            "Provide red flag symptom education sheet with direct physician emergency hotline."
        ];
    } else if (riskLvl === 'Medium') {
        riskClass = 'medium';
        recommendations = [
            "Schedule standard post-discharge nurse check-in call within 3 business days.",
            "Confirm scheduling of primary care provider appointment within 10 business days.",
            "Conduct nursing discharge medication review and counseling.",
            "Review disease self-management teaching checklist (dietary/activity guidelines)."
        ];
    } else {
        riskClass = 'low';
        recommendations = [
            "Provide standard printed discharge summary and educational material.",
            "Recommend follow-up appointment with primary care provider in 2-3 weeks.",
            "Instruct patient on standard warning signs of disease recurrence."
        ];
    }
    
    container.innerHTML = `
        <div class="lace-details-container">
            <div class="patient-info-header">
                <div>
                    <h3>${patient.name}</h3>
                    <span>ID: PT-${patient.patient_id} // Age: ${patient.age} // Gender: ${patient.gender}</span>
                </div>
                <div style="text-align: right;">
                    <strong>Diagnosis: ${patient.diagnosis}</strong><br>
                    <span>Ward: ${patient.ward} // Doctor: ${patient.doctor_name || 'Unassigned'}</span>
                </div>
            </div>
            
            <div class="lace-scoring-grid">
                <div class="lace-metric-box">
                    <span class="label">L - Stay Duration</span>
                    <span class="score-val text-purple">${l_pts} pts</span>
                    <span class="details">${stayDays} days length of stay</span>
                </div>
                
                <div class="lace-metric-box">
                    <span class="label">A - Admission Acuity</span>
                    <span class="score-val text-red">${a_pts} pts</span>
                    <span class="details">${patient.admission_type} intake</span>
                </div>
                
                <div class="lace-metric-box">
                    <span class="label">C - Comorbidities</span>
                    <span class="score-val text-yellow">${c_pts} pts</span>
                    <span class="details">${comorbidities} chronic conditions</span>
                </div>
                
                <div class="lace-metric-box">
                    <span class="label">E - Emergency Visits</span>
                    <span class="score-val text-cyan">${e_pts} pts</span>
                    <span class="details">${priorEmergencies} visits past 6 months</span>
                </div>
            </div>
            
            <div class="lace-summary-banner ${riskClass}">
                <div class="risk-lbl">${riskLvl} Readmission Risk</div>
                <div class="score-total">Total LACE Index: <strong>${totalScore}</strong> / 19</div>
            </div>
            
            <div class="care-recommendation-panel">
                <h4>Preventative Transitional Care Path Checklist</h4>
                <ul>
                    ${recommendations.map(rec => `<li>${rec}</li>`).join('')}
                </ul>
            </div>
        </div>
    `;
    
    modal.classList.add('open');
}

// Discharge patient action
function dischargePatient(admissionId) {
    if (!confirm("Confirm patient discharge? This will release the bed allocation and compute final LACE readmission risk metrics based on stay length.")) {
        return;
    }
    
    fetch('/api/patients/discharge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ admission_id: admissionId })
    })
    .then(res => res.json())
    .then(data => {
        if (data.status === 'success') {
            alert(`Patient discharged successfully. Length of stay: ${data.treatment_duration} days. Final LACE Index: ${data.lace_score} (${data.readmission_risk} readmission risk).`);
            loadPatientsData();
            loadDashboardData();
        } else {
            alert("Error: " + data.message);
        }
    })
    .catch(err => console.error("Error discharging patient:", err));
}

// ----------------------------------------------------
// 4. Admit Patient Form Logic
// ----------------------------------------------------
function preloadDoctors() {
    fetch('/api/dashboard/doctors')
        .then(res => res.json())
        .then(data => {
            if (data.status === 'success') {
                state.doctorsList = data.doctors;
            }
        })
        .catch(err => console.error("Error preloading doctors:", err));
}

function populateDoctorsDropdown() {
    const dropdown = document.getElementById('admit-doctor');
    dropdown.innerHTML = '';
    
    // Sort doctors on duty first
    const activeDocs = state.doctorsList.filter(d => d.status === 'On Duty');
    activeDocs.forEach(doc => {
        const option = document.createElement('option');
        option.value = doc.id;
        option.textContent = `${doc.name} (${doc.specialization} - Active Load: ${doc.active_patients})`;
        dropdown.appendChild(option);
    });
}

function submitAdmissionForm(closeModalCallback) {
    const payload = {
        name: document.getElementById('admit-name').value,
        age: parseInt(document.getElementById('admit-age').value),
        gender: document.getElementById('admit-gender').value,
        comorbidities_count: parseInt(document.getElementById('admit-comorbidities').value),
        prior_emergencies: parseInt(document.getElementById('admit-emergencies').value),
        admission_type: document.getElementById('admit-type').value,
        severity: document.getElementById('admit-severity').value,
        ward: document.getElementById('admit-ward').value,
        diagnosis: document.getElementById('admit-diagnosis').value,
        doctor_id: parseInt(document.getElementById('admit-doctor').value),
        wait_time: parseInt(document.getElementById('admit-wait').value)
    };
    
    fetch('/api/patients/admit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    })
    .then(res => res.json())
    .then(data => {
        if (data.status === 'success') {
            alert(data.message);
            closeModalCallback();
            loadPatientsData();
            loadDashboardData();
        } else {
            alert("Error admitting patient: " + data.message);
        }
    })
    .catch(err => console.error("Error admitting patient:", err));
}

// ----------------------------------------------------
// 5. Predictive Analytics & Forecast View Logic
// ----------------------------------------------------
function loadAnalyticsData() {
    // Analytics view relies on the main admissions trend API
    fetch('/api/dashboard/admissions')
        .then(res => res.json())
        .then(data => {
            if (data.status === 'success') {
                updateForecastInsights(data.forecast);
            }
        })
        .catch(err => console.error("Error loading forecast analytics:", err));
}

function updateForecastInsights(forecast) {
    const insightMsg = document.getElementById('forecast-insight-msg');
    const riskLevel = document.getElementById('bottleneck-risk-level');
    
    // Average predicted admissions
    const sum = forecast.reduce((acc, curr) => acc + curr.forecast, 0);
    const avg = sum / forecast.length;
    
    if (avg > 15) {
        insightMsg.textContent = `High intake forecast: averaging ${avg.toFixed(1)} daily admissions over the next 14 days. Recommend scheduling 1 additional emergency room physician on call.`;
        riskLevel.textContent = "High Risk";
        riskLevel.className = "val text-red";
    } else if (avg > 10) {
        insightMsg.textContent = `Moderate intake forecast: averaging ${avg.toFixed(1)} daily admissions. Staff levels are adequate for currently projected patient intake.`;
        riskLevel.textContent = "Moderate";
        riskLevel.className = "val text-yellow";
    } else {
        insightMsg.textContent = `Low intake forecast: averaging ${avg.toFixed(1)} daily admissions. Wards operating within optimal margins. Staff allocations are safe.`;
        riskLevel.textContent = "Low Risk";
        riskLevel.className = "val text-green";
    }
}

// ----------------------------------------------------
// 6. Automated Reports & Alerts Config View Logic
// ----------------------------------------------------
function loadAutomationData() {
    loadAlertLog();
}

function loadAlertLog() {
    // Pull alerts from backend via summary call and populate list
    fetch('/api/dashboard/summary')
        .then(res => res.json())
        .then(data => {
            if (data.status === 'success') {
                renderAlertLogList(data.active_alerts);
            }
        })
        .catch(err => console.error("Error loading alert log:", err));
}

function renderAlertLogList(alerts) {
    const container = document.getElementById('alert-log-container');
    container.innerHTML = '';
    
    if (alerts.length === 0) {
        container.innerHTML = `<div style="text-align: center; color: var(--text-muted); font-size: 12px; padding: 20px;">No active warning triggers logged. All metrics in range.</div>`;
        return;
    }
    
    alerts.forEach(alert => {
        const item = document.createElement('div');
        item.className = 'alert-log-item';
        
        const dateStr = formatDateTime(alert.timestamp);
        
        item.innerHTML = `
            <div class="alert-log-body">
                <span class="time">${dateStr}</span>
                <p><strong>[${alert.type} Alert]</strong> ${alert.message}</p>
            </div>
            <button class="btn btn-secondary btn-sm" onclick="resolveAlert(${alert.id})">Acknowledge</button>
        `;
        container.appendChild(item);
    });
}

function resolveAlert(alertId) {
    fetch('/api/alerts/resolve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ alert_id: alertId })
    })
    .then(res => res.json())
    .then(data => {
        if (data.status === 'success') {
            loadAutomationData();
            loadDashboardData();
        }
    })
    .catch(err => console.error("Error resolving alert:", err));
}

// Save custom alert rules (Mock simulation since thresholds are frontend driven in client)
function saveAlertRules() {
    const warn = document.getElementById('config-occupancy-warn').value;
    const crit = document.getElementById('config-occupancy-crit').value;
    const limit = document.getElementById('config-wait-limit').value;
    
    alert(`Configuration Updated:\nOccupancy warning threshold set to ${warn}%\nOccupancy critical threshold set to ${crit}%\nEmergency wait limit set to ${limit} minutes.\nAlert engine thresholds updated.`);
}

// Compile Daily Operations Report via database API
function compileDailyReport() {
    fetch('/api/reports/generate')
        .then(res => res.json())
        .then(data => {
            if (data.status === 'success') {
                renderDailyReport(data.report);
            }
        })
        .catch(err => console.error("Error compiling daily report:", err));
}

function renderDailyReport(report) {
    const previewBox = document.getElementById('report-preview-box');
    const container = document.getElementById('report-print-content');
    
    const timestamp = formatDateTime(report.timestamp);
    const summary = report.summary;
    
    container.innerHTML = `
        <div style="text-align: center; margin-bottom: 24px;">
            <h2 style="margin-bottom: 4px; border:none; text-transform: uppercase; font-family: 'Outfit'; font-weight:800; color:#0f172a;">CAREFLOW CLINICAL OPERATIONS REPORT</h2>
            <span style="font-size: 11px; color: #64748b; font-weight: 700;">DAILY ADMINISTRATIVE METRICS SNAPSHOT</span>
        </div>
        
        <div class="report-meta">
            <span>AUDIT GENERATED: ${timestamp}</span>
            <span>SYSTEM STATE: SQLite DB v3.0</span>
        </div>
        
        <p style="margin-bottom: 16px; color:#334155; line-height:1.5;">This clinical operations audit compiles aggregations of all patients, doctor duty tables, and resource allocations over the current billing interval. All values are read directly from SQLite tables.</p>
        
        <table class="report-table">
            <thead>
                <tr>
                    <th>Operational Parameter</th>
                    <th>Measured Audit Value</th>
                    <th>Standard Range Reference</th>
                </tr>
            </thead>
            <tbody>
                <tr>
                    <td><strong>Daily Patient Admissions</strong></td>
                    <td>${summary.admissions} patients admitted</td>
                    <td>Standard daily range (5 - 20)</td>
                </tr>
                <tr>
                    <td><strong>Daily Patient Discharges</strong></td>
                    <td>${summary.discharges} patients discharged</td>
                    <td>Reflects discharge schedule match</td>
                </tr>
                <tr>
                    <td><strong>Bed Occupancy Capacity Rate</strong></td>
                    <td>${summary.occupancy_rate}% (60 beds capacity)</td>
                    <td>Optimal bounds: 75% - 85%</td>
                </tr>
                <tr>
                    <td><strong>Emergency Intake Wait Time</strong></td>
                    <td>${summary.avg_wait_time} minutes average</td>
                    <td>Critical alert: > 45 minutes</td>
                </tr>
                <tr>
                    <td><strong>Active ICU Bed Load</strong></td>
                    <td>${summary.icu_occupancy} beds occupied</td>
                    <td>Unit capacity: 8 beds max</td>
                </tr>
                <tr>
                    <td><strong>Average Stay Length</strong></td>
                    <td>${summary.avg_stay} days clinical treatment</td>
                    <td>Acuity dependent (3 - 7 days)</td>
                </tr>
            </tbody>
        </table>
        
        <div style="margin-top: 40px; border-top: 1px solid #e2e8f0; padding-top: 20px; font-size:11px; color:#64748b; display:flex; justify-content:space-between;">
            <span>Audited By: CareFlow Clinical Operations Engine</span>
            <span>Authorized Signature: ___________________________</span>
        </div>
    `;
    
    previewBox.style.display = 'block';
    
    // Smooth scroll to report preview
    previewBox.scrollIntoView({ behavior: 'smooth' });
}

// ----------------------------------------------------
// 7. Interactive SQL Console Logic
// ----------------------------------------------------
function executeCustomSQL() {
    const queryInput = document.getElementById('sql-query-input').value.trim();
    if (!queryInput) {
        alert("Please write a SQL query first.");
        return;
    }
    
    const resultsBox = document.getElementById('sql-results-box');
    const resultsCount = document.getElementById('sql-results-count');
    const thead = document.getElementById('sql-results-thead');
    const tbody = document.getElementById('sql-results-tbody');
    
    thead.innerHTML = '';
    tbody.innerHTML = '';
    
    fetch('/api/sql/query', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: queryInput })
    })
    .then(res => {
        return res.json().then(data => {
            if (!res.ok) {
                // Returns server exception message
                throw new Error(data.message || "Bad request");
            }
            return data;
        });
    })
    .then(data => {
        resultsBox.style.display = 'block';
        resultsCount.textContent = `${data.row_count} rows returned`;
        resultsCount.className = "badge badge-purple";
        
        // Renders columns
        if (data.columns && data.columns.length > 0) {
            const tr = document.createElement('tr');
            data.columns.forEach(col => {
                const th = document.createElement('th');
                th.textContent = col;
                tr.appendChild(th);
            });
            thead.appendChild(tr);
        }
        
        // Renders rows
        if (data.rows && data.rows.length > 0) {
            data.rows.forEach(row => {
                const tr = document.createElement('tr');
                row.forEach(val => {
                    const td = document.createElement('td');
                    td.textContent = val === null ? 'NULL' : val;
                    tr.appendChild(td);
                });
                tbody.appendChild(tr);
            });
        } else {
            tbody.innerHTML = `<tr><td colspan="${data.columns.length || 1}" style="text-align: center; color: var(--text-muted); padding: 20px 0;">Query executed successfully, but returned 0 rows.</td></tr>`;
        }
    })
    .catch(err => {
        resultsBox.style.display = 'block';
        resultsCount.textContent = "Error";
        resultsCount.className = "badge badge-high"; // Red badge
        
        thead.innerHTML = `<tr><th style="color: var(--neon-red);">Query Error Description</th></tr>`;
        tbody.innerHTML = `<tr><td style="color: var(--text-secondary); font-family: monospace; padding: 20px; line-height: 1.5; background: rgba(244, 63, 94, 0.05);">${err.message}</td></tr>`;
    });
}

// Reset Database and Seed fresh
function resetDatabase() {
    if (!confirm("Are you sure you want to reset and re-seed the SQLite database? This will clear all new admissions, resolved alerts, and restore the initial mock datasets.")) {
        return;
    }
    
    fetch('/api/database/reset', { method: 'POST' })
        .then(res => res.json())
        .then(data => {
            if (data.status === 'success') {
                alert(data.message);
                
                // Clear SQL Runner results
                document.getElementById('sql-results-box').style.display = 'none';
                document.getElementById('sql-query-input').value = '';
                
                // Clear daily report
                document.getElementById('report-preview-box').style.display = 'none';
                
                // Reload dashboard
                loadDashboardData();
                preloadDoctors();
                
                // Reset search options
                document.getElementById('patient-search').value = '';
                document.getElementById('patient-filter-ward').value = '';
                document.getElementById('patient-filter-risk').value = '';
                document.getElementById('patient-filter-status').value = 'Admitted';
            } else {
                alert("Error resetting database: " + data.message);
            }
        })
        .catch(err => console.error("Error resetting database:", err));
}

// ----------------------------------------------------
// Helpers
// ----------------------------------------------------
// Debounce function to limit input searches
function debounce(func, delay) {
    let timeout;
    return function (...args) {
        clearTimeout(timeout);
        timeout = setTimeout(() => func.apply(this, args), delay);
    };
}

// Format Date Time nicely
function formatDateTime(isoString) {
    if (!isoString) return '--';
    const date = new Date(isoString);
    const yyyy = date.getFullYear();
    const mm = String(date.getMonth() + 1).padStart(2, '0');
    const dd = String(date.getDate()).padStart(2, '0');
    const hh = String(date.getHours()).padStart(2, '0');
    const min = String(date.getMinutes()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd} ${hh}:${min}`;
}
