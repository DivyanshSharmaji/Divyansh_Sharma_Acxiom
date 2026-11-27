let leadChartInstance = null;
let oppChartInstance = null;
let salesChartInstance = null;

document.addEventListener("DOMContentLoaded", async () => {
    const user = await initAuthenticatedPage("dashboard");
    if (!user) return;

    const rangeFilter = document.getElementById("rangeFilter");
    const customDates = document.getElementById("customDates");

    rangeFilter.addEventListener("change", () => {
        if (rangeFilter.value === "custom") {
            customDates.classList.remove("d-none");
        } else {
            customDates.classList.add("d-none");
        }
    });

    document.getElementById("applyFilterBtn").addEventListener("click", loadDashboard);

    await loadDashboard();
});

async function loadDashboard() {
    const range = document.getElementById("rangeFilter").value;
    let query = `?range=${encodeURIComponent(range)}`;

    if (range === "custom") {
        const from = document.getElementById("fromDate").value;
        const to = document.getElementById("toDate").value;
        if (from) query += `&from=${encodeURIComponent(from)}`;
        if (to) query += `&to=${encodeURIComponent(to)}`;
    }

    try {
        const data = await apiRequest("/api/dashboard" + query);
        renderKpis(data.kpis);
        renderAdminStats(data.adminStats);
        renderCharts(data);
        renderUpcomingFollowUps(data.upcomingFollowUps || []);
    } catch (err) {
        showAlert(err.message, "danger");
    }
}

function renderKpis(kpis) {
    document.getElementById("kpiCustomers").textContent = kpis.totalCustomers;
    document.getElementById("kpiTotalLeads").textContent = kpis.totalLeads;
    document.getElementById("kpiOpenLeads").textContent = kpis.openLeads;
    document.getElementById("kpiTotalOpps").textContent = kpis.totalOpportunities;
    document.getElementById("kpiOpenOpps").textContent = kpis.openOpportunities;
    document.getElementById("kpiWonOpps").textContent = kpis.wonOpportunities;
    document.getElementById("kpiLostOpps").textContent = kpis.lostOpportunities;
    document.getElementById("kpiPipelineValue").textContent = formatCurrency(kpis.totalPipelineValue);
    document.getElementById("kpiWeightedValue").textContent = "Weighted: " + formatCurrency(kpis.weightedPipelineValue);
    document.getElementById("pendingFollowUpCount").textContent = kpis.pendingFollowUps;
}

function renderAdminStats(stats) {
    const row = document.getElementById("adminStatsRow");
    if (!stats) {
        row.classList.add("d-none");
        return;
    }

    row.classList.remove("d-none");
    document.getElementById("statTotalUsers").textContent = stats.totalUsers;
    document.getElementById("statActiveUsers").textContent = stats.activeUsers;
    document.getElementById("statLockedUsers").textContent = stats.lockedUsers;
    document.getElementById("statFailedLogins").textContent = stats.failedLoginsLast24h;
}

function renderCharts(data) {
    if (leadChartInstance) leadChartInstance.destroy();
    if (oppChartInstance) oppChartInstance.destroy();
    if (salesChartInstance) salesChartInstance.destroy();

    leadChartInstance = new Chart(document.getElementById("leadStatusChart"), {
        type: "doughnut",
        data: {
            labels: data.leadStatusChart.labels,
            datasets: [{
                data: data.leadStatusChart.data,
                backgroundColor: ["#0d6efd", "#0dcaf0", "#ffc107", "#dc3545", "#198754"]
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { position: "bottom" } }
        }
    });

    oppChartInstance = new Chart(document.getElementById("oppPipelineChart"), {
        type: "bar",
        data: {
            labels: data.opportunityPipelineChart.labels,
            datasets: [{
                label: "Deals Count",
                data: data.opportunityPipelineChart.counts,
                backgroundColor: ["#6c757d", "#0d6efd", "#fd7e14", "#198754", "#dc3545"]
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
                y: { beginAtZero: true, ticks: { stepSize: 1 } }
            },
            plugins: { legend: { display: false } }
        }
    });

    salesChartInstance = new Chart(document.getElementById("monthlySalesChart"), {
        type: "line",
        data: {
            labels: data.monthlySalesChart.labels,
            datasets: [{
                label: "Won Revenue (₹)",
                data: data.monthlySalesChart.data,
                borderColor: "#198754",
                backgroundColor: "rgba(25, 135, 84, 0.15)",
                fill: true,
                tension: 0.3
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
                y: { beginAtZero: true }
            }
        }
    });
}

function renderUpcomingFollowUps(items) {
    const tbody = document.getElementById("upcomingFollowUpsBody");
    if (items.length === 0) {
        tbody.innerHTML = `<tr><td colspan="5" class="text-center text-muted py-3">No pending follow-ups.</td></tr>`;
        return;
    }

    tbody.innerHTML = items.map(item => `
        <tr>
            <td>${escapeHtml(item.subject)}</td>
            <td><span class="badge bg-secondary">${escapeHtml(item.followUpType)}</span></td>
            <td>${escapeHtml(item.relatedTo)}</td>
            <td>${formatDate(item.followUpDate)}</td>
            <td>
                ${item.isOverdue
                    ? '<span class="badge bg-danger">Overdue</span>'
                    : '<span class="badge bg-info text-dark">Upcoming</span>'}
            </td>
        </tr>
    `).join("");
}