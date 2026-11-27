let activeReport = "pipeline";
let currentCsvHeaders = [];
let currentCsvRows = [];

document.addEventListener("DOMContentLoaded", async () => {
    const user = await initAuthenticatedPage("reports");
    if (!user) return;

    if (user.role === "Admin" || user.role === "Manager") {
        document.getElementById("userActivityTabItem").classList.remove("d-none");
    }

    const tabButtons = document.querySelectorAll("#reportTabs button");
    for (let i = 0; i < tabButtons.length; i++) {
        tabButtons[i].addEventListener("click", (e) => {
            for (let j = 0; j < tabButtons.length; j++) {
                tabButtons[j].classList.remove("active");
            }
            e.target.classList.add("active");
            activeReport = e.target.getAttribute("data-report");
            setupFilterBar(activeReport);
            loadReport();
        });
    }

    document.getElementById("applyReportFilterBtn").addEventListener("click", loadReport);
    document.getElementById("exportCsvBtn").addEventListener("click", exportCurrentReportCsv);

    setupFilterBar(activeReport);
    await loadReport();
});

function setupFilterBar(reportName) {
    const bar = document.getElementById("reportFilterBar");
    const select = document.getElementById("reportStatusFilter");

    if (reportName === "customers") {
        bar.classList.remove("d-none");
        select.innerHTML = `
            <option value="">All</option>
            <option value="Active">Active</option>
            <option value="Inactive">Inactive</option>
        `;
    } else if (reportName === "leads") {
        bar.classList.remove("d-none");
        select.innerHTML = `
            <option value="">All</option>
            <option value="New">New</option>
            <option value="Contacted">Contacted</option>
            <option value="Qualified">Qualified</option>
            <option value="Unqualified">Unqualified</option>
            <option value="Converted">Converted</option>
            <option value="Lost">Lost</option>
        `;
    } else {
        bar.classList.add("d-none");
        select.innerHTML = "";
    }
}

async function loadReport() {
    const summaryArea = document.getElementById("reportSummaryArea");
    const contentArea = document.getElementById("reportContentArea");

    summaryArea.classList.add("d-none");
    summaryArea.innerHTML = "";
    contentArea.innerHTML = `<div class="card table-card p-4 text-center text-muted">Loading report...</div>`;

    try {
        if (activeReport === "pipeline") {
            const data = await apiRequest("/api/reports/pipeline");
            renderPipelineReport(data);
        } else if (activeReport === "conversion") {
            const data = await apiRequest("/api/reports/conversion");
            renderConversionReport(data);
        } else if (activeReport === "customers") {
            const status = document.getElementById("reportStatusFilter").value;
            const query = status ? `?status=${encodeURIComponent(status)}` : "";
            const rows = await apiRequest("/api/reports/customers" + query);
            renderCustomerReport(rows);
        } else if (activeReport === "leads") {
            const status = document.getElementById("reportStatusFilter").value;
            const query = status ? `?status=${encodeURIComponent(status)}` : "";
            const rows = await apiRequest("/api/reports/leads" + query);
            renderLeadReport(rows);
        } else if (activeReport === "followups") {
            const data = await apiRequest("/api/reports/followups");
            renderFollowUpReport(data);
        } else if (activeReport === "user-activity") {
            const rows = await apiRequest("/api/reports/user-activity");
            renderUserActivityReport(rows);
        }
    } catch (err) {
        contentArea.innerHTML = `<div class="alert alert-danger">${escapeHtml(err.message)}</div>`;
    }
}

function renderPipelineReport(data) {
    const byStage = data.byStage || [];
    const byOwner = data.byOwner || [];
    const items = data.items || [];

    currentCsvHeaders = ["Opportunity", "Customer", "Stage", "Amount", "Probability %", "Weighted Pipeline", "Expected Close", "Status", "Owner"];
    currentCsvRows = items.map(o => [
        o.opportunityName, o.customerName, o.stage, o.amount, o.probability,
        o.weightedPipeline, formatDate(o.expectedCloseDate), o.status, o.owner
    ]);

    let stageRows = byStage.length === 0
        ? `<tr><td colspan="4" class="text-center text-muted py-3">No pipeline data.</td></tr>`
        : byStage.map(s => `
            <tr>
                <td class="fw-semibold">${escapeHtml(s.stage)}</td>
                <td>${s.count}</td>
                <td>${formatCurrency(s.totalAmount)}</td>
                <td class="text-success fw-semibold">${formatCurrency(s.weightedAmount)}</td>
            </tr>`).join("");

    let ownerRows = byOwner.length === 0
        ? `<tr><td colspan="4" class="text-center text-muted py-3">No owner data.</td></tr>`
        : byOwner.map(o => `
            <tr>
                <td class="fw-semibold">${escapeHtml(o.owner)}</td>
                <td>${o.dealCount}</td>
                <td>${formatCurrency(o.totalAmount)}</td>
                <td class="text-success fw-semibold">${formatCurrency(o.weightedAmount)}</td>
            </tr>`).join("");

    let dealRows = items.length === 0
        ? `<tr><td colspan="8" class="text-center text-muted py-3">No opportunities found.</td></tr>`
        : items.map(o => `
            <tr>
                <td class="fw-semibold">${escapeHtml(o.opportunityName)}</td>
                <td>${escapeHtml(o.customerName)}</td>
                <td>${escapeHtml(o.stage)}</td>
                <td>${formatCurrency(o.amount)}</td>
                <td>${o.probability}%</td>
                <td class="text-success fw-semibold">${formatCurrency(o.weightedPipeline)}</td>
                <td>${formatDate(o.expectedCloseDate)}</td>
                <td>${escapeHtml(o.owner)}</td>
            </tr>`).join("");

    document.getElementById("reportContentArea").innerHTML = `
        <div class="row g-3 mb-4">
            <div class="col-lg-6">
                <div class="card table-card h-100">
                    <div class="card-header bg-white fw-semibold">Stage-Wise Pipeline</div>
                    <div class="table-responsive">
                        <table class="table table-sm mb-0">
                            <thead class="table-light">
                                <tr><th>Stage</th><th>Deals</th><th>Total Value</th><th>Weighted</th></tr>
                            </thead>
                            <tbody>${stageRows}</tbody>
                        </table>
                    </div>
                </div>
            </div>
            <div class="col-lg-6">
                <div class="card table-card h-100">
                    <div class="card-header bg-white fw-semibold">Owner-Wise Pipeline</div>
                    <div class="table-responsive">
                        <table class="table table-sm mb-0">
                            <thead class="table-light">
                                <tr><th>Owner</th><th>Deals</th><th>Total Value</th><th>Weighted</th></tr>
                            </thead>
                            <tbody>${ownerRows}</tbody>
                        </table>
                    </div>
                </div>
            </div>
        </div>
        <div class="card table-card">
            <div class="card-header bg-white fw-semibold">Opportunity Details</div>
            <div class="table-responsive">
                <table class="table table-hover mb-0 small">
                    <thead class="table-light">
                        <tr>
                            <th>Opportunity</th><th>Customer</th><th>Stage</th><th>Amount</th>
                            <th>Prob.</th><th>Weighted</th><th>Close Date</th><th>Owner</th>
                        </tr>
                    </thead>
                    <tbody>${dealRows}</tbody>
                </table>
            </div>
        </div>
    `;
}

function renderConversionReport(data) {
    currentCsvHeaders = ["Metric", "Value"];
    currentCsvRows = [
        ["Total Leads", data.totalLeads],
        ["Converted Leads", data.convertedLeads],
        ["Not Converted Leads", data.notConvertedLeads],
        ["Lead Conversion Rate (%)", data.leadConversionRate],
        ["Total Opportunities", data.totalOpportunities],
        ["Won Opportunities", data.wonOpportunities],
        ["Lost Opportunities", data.lostOpportunities],
        ["Opportunity Win Rate (%)", data.opportunityWinRate],
        ["Total Won Revenue", data.totalWonRevenue]
    ];

    document.getElementById("reportContentArea").innerHTML = `
        <div class="row g-3">
            <div class="col-md-4">
                <div class="card kpi-card p-3">
                    <div class="kpi-label">Lead Conversion Rate</div>
                    <div class="kpi-value text-primary">${data.leadConversionRate}%</div>
                    <div class="small text-muted">${data.convertedLeads} converted out of ${data.totalLeads} leads</div>
                </div>
            </div>
            <div class="col-md-4">
                <div class="card kpi-card p-3">
                    <div class="kpi-label">Opportunity Win Rate</div>
                    <div class="kpi-value text-success">${data.opportunityWinRate}%</div>
                    <div class="small text-muted">${data.wonOpportunities} won / ${data.lostOpportunities} lost</div>
                </div>
            </div>
            <div class="col-md-4">
                <div class="card kpi-card p-3">
                    <div class="kpi-label">Total Won Revenue</div>
                    <div class="kpi-value text-success">${formatCurrency(data.totalWonRevenue)}</div>
                    <div class="small text-muted">Across ${data.totalOpportunities} total opportunities</div>
                </div>
            </div>
        </div>
    `;
}

function renderCustomerReport(rows) {
    currentCsvHeaders = ["Code", "Customer Name", "Company", "Email", "Phone", "Status", "Owner", "Created Date"];
    currentCsvRows = rows.map(c => [
        c.customerCode, c.customerName, c.companyName || "", c.email, c.phone, c.status, c.owner, formatDate(c.createdDate)
    ]);

    const bodyHtml = rows.length === 0
        ? `<tr><td colspan="8" class="text-center text-muted py-4">No customers found.</td></tr>`
        : rows.map(c => `
            <tr>
                <td class="fw-semibold">${escapeHtml(c.customerCode)}</td>
                <td>${escapeHtml(c.customerName)}</td>
                <td>${escapeHtml(c.companyName || "-")}</td>
                <td>${escapeHtml(c.email)}</td>
                <td>${escapeHtml(c.phone)}</td>
                <td>${escapeHtml(c.status)}</td>
                <td>${escapeHtml(c.owner)}</td>
                <td>${formatDate(c.createdDate)}</td>
            </tr>`).join("");

    document.getElementById("reportContentArea").innerHTML = `
        <div class="card table-card">
            <div class="table-responsive">
                <table class="table table-hover mb-0 small">
                    <thead class="table-light">
                        <tr><th>Code</th><th>Name</th><th>Company</th><th>Email</th><th>Phone</th><th>Status</th><th>Owner</th><th>Created</th></tr>
                    </thead>
                    <tbody>${bodyHtml}</tbody>
                </table>
            </div>
        </div>
    `;
}

function renderLeadReport(rows) {
    currentCsvHeaders = ["Code", "Lead Name", "Company", "Source", "Status", "Expected Value", "Owner", "Created Date"];
    currentCsvRows = rows.map(l => [
        l.leadCode, l.leadName, l.companyName || "", l.source, l.status, l.expectedValue, l.owner, formatDate(l.createdDate)
    ]);

    const bodyHtml = rows.length === 0
        ? `<tr><td colspan="8" class="text-center text-muted py-4">No leads found.</td></tr>`
        : rows.map(l => `
            <tr>
                <td class="fw-semibold">${escapeHtml(l.leadCode)}</td>
                <td>${escapeHtml(l.leadName)}</td>
                <td>${escapeHtml(l.companyName || "-")}</td>
                <td>${escapeHtml(l.source)}</td>
                <td>${escapeHtml(l.status)}</td>
                <td>${formatCurrency(l.expectedValue)}</td>
                <td>${escapeHtml(l.owner)}</td>
                <td>${formatDate(l.createdDate)}</td>
            </tr>`).join("");

    document.getElementById("reportContentArea").innerHTML = `
        <div class="card table-card">
            <div class="table-responsive">
                <table class="table table-hover mb-0 small">
                    <thead class="table-light">
                        <tr><th>Code</th><th>Lead Name</th><th>Company</th><th>Source</th><th>Status</th><th>Expected Value</th><th>Owner</th><th>Created</th></tr>
                    </thead>
                    <tbody>${bodyHtml}</tbody>
                </table>
            </div>
        </div>
    `;
}

function renderFollowUpReport(data) {
    const s = data.summary || { planned: 0, completed: 0, missed: 0, overdue: 0 };
    const items = data.items || [];

    const summaryArea = document.getElementById("reportSummaryArea");
    summaryArea.classList.remove("d-none");
    summaryArea.innerHTML = `
        <div class="col-6 col-md-3"><div class="card kpi-card p-3"><div class="kpi-label">Planned</div><div class="kpi-value text-primary">${s.planned}</div></div></div>
        <div class="col-6 col-md-3"><div class="card kpi-card p-3"><div class="kpi-label">Completed</div><div class="kpi-value text-success">${s.completed}</div></div></div>
        <div class="col-6 col-md-3"><div class="card kpi-card p-3"><div class="kpi-label">Missed</div><div class="kpi-value text-warning">${s.missed}</div></div></div>
        <div class="col-6 col-md-3"><div class="card kpi-card p-3"><div class="kpi-label">Overdue</div><div class="kpi-value text-danger">${s.overdue}</div></div></div>
    `;

    currentCsvHeaders = ["Subject", "Type", "Related To", "Date", "Status", "Overdue", "Owner"];
    currentCsvRows = items.map(f => [
        f.subject, f.followUpType, f.relatedTo, formatDate(f.followUpDate), f.status, f.isOverdue ? "Yes" : "No", f.owner
    ]);

    const bodyHtml = items.length === 0
        ? `<tr><td colspan="6" class="text-center text-muted py-4">No follow-ups recorded.</td></tr>`
        : items.map(f => `
            <tr>
                <td class="fw-semibold">${escapeHtml(f.subject)}</td>
                <td>${escapeHtml(f.followUpType)}</td>
                <td>${escapeHtml(f.relatedTo)}</td>
                <td>${formatDate(f.followUpDate)}</td>
                <td>${f.isOverdue ? '<span class="badge bg-danger">Overdue</span>' : escapeHtml(f.status)}</td>
                <td>${escapeHtml(f.owner)}</td>
            </tr>`).join("");

    document.getElementById("reportContentArea").innerHTML = `
        <div class="card table-card">
            <div class="table-responsive">
                <table class="table table-hover mb-0 small">
                    <thead class="table-light">
                        <tr><th>Subject</th><th>Type</th><th>Related To</th><th>Date</th><th>Status</th><th>Owner</th></tr>
                    </thead>
                    <tbody>${bodyHtml}</tbody>
                </table>
            </div>
        </div>
    `;
}

function renderUserActivityReport(rows) {
    currentCsvHeaders = ["User", "Email", "Total Actions", "Logins", "Creates", "Updates", "Deletes", "Last Activity"];
    currentCsvRows = rows.map(u => [
        u.name, u.email, u.totalActions, u.logins, u.creates, u.updates, u.deletes, formatDateTime(u.lastActivity)
    ]);

    const bodyHtml = rows.length === 0
        ? `<tr><td colspan="8" class="text-center text-muted py-4">No user activity yet.</td></tr>`
        : rows.map(u => `
            <tr>
                <td class="fw-semibold">${escapeHtml(u.name)}</td>
                <td>${escapeHtml(u.email)}</td>
                <td><strong>${u.totalActions}</strong></td>
                <td>${u.logins}</td>
                <td>${u.creates}</td>
                <td>${u.updates}</td>
                <td>${u.deletes}</td>
                <td>${formatDateTime(u.lastActivity)}</td>
            </tr>`).join("");

    document.getElementById("reportContentArea").innerHTML = `
        <div class="card table-card">
            <div class="table-responsive">
                <table class="table table-hover mb-0 small">
                    <thead class="table-light">
                        <tr><th>User</th><th>Email</th><th>Total</th><th>Logins</th><th>Creates</th><th>Updates</th><th>Deletes</th><th>Last Activity</th></tr>
                    </thead>
                    <tbody>${bodyHtml}</tbody>
                </table>
            </div>
        </div>
    `;
}

function exportCurrentReportCsv() {
    if (currentCsvHeaders.length === 0) {
        showAlert("Nothing to export yet.", "warning");
        return;
    }

    const lines = [currentCsvHeaders.join(",")];
    for (let i = 0; i < currentCsvRows.length; i++) {
        const escaped = currentCsvRows[i].map(cell => {
            const str = String(cell ?? "").replace(/"/g, '""');
            return `"${str}"`;
        });
        lines.push(escaped.join(","));
    }

    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `AcxiomCRM_${activeReport}_report.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
}