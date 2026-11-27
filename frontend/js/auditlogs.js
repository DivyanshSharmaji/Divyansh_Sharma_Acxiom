let auditDetailModal = null;
let auditRows = [];

document.addEventListener("DOMContentLoaded", async () => {
    const user = await initAuthenticatedPage("auditlogs", ["Admin"]);
    if (!user) return;

    auditDetailModal = new bootstrap.Modal(document.getElementById("auditDetailModal"));

    await loadUsersDropdown();
    await loadAuditLogs();

    document.getElementById("filterBtn").addEventListener("click", loadAuditLogs);
    document.getElementById("resetBtn").addEventListener("click", () => {
        document.getElementById("userFilter").value = "";
        document.getElementById("moduleFilter").value = "";
        document.getElementById("actionFilter").value = "";
        document.getElementById("fromDate").value = "";
        document.getElementById("toDate").value = "";
        loadAuditLogs();
    });
});

async function loadUsersDropdown() {
    try {
        const users = await apiRequest("/api/users");
        const select = document.getElementById("userFilter");
        let html = `<option value="">All Users</option>`;

        for (let i = 0; i < users.length; i++) {
            const u = users[i];
            html += `<option value="${escapeHtml(u.id)}">${escapeHtml(u.fullName)} (${escapeHtml(u.email)})</option>`;
        }
        select.innerHTML = html;
    } catch (err) {
        showAlert(err.message, "danger");
    }
}

async function loadAuditLogs() {
    const userId = document.getElementById("userFilter").value;
    const moduleName = document.getElementById("moduleFilter").value;
    const actionName = document.getElementById("actionFilter").value;
    const from = document.getElementById("fromDate").value;
    const to = document.getElementById("toDate").value;

    const params = new URLSearchParams();
    if (userId) params.append("userId", userId);
    if (moduleName) params.append("module", moduleName);
    if (actionName) params.append("actionName", actionName);
    if (from) params.append("from", from);
    if (to) params.append("to", to);

    const query = params.toString() ? "?" + params.toString() : "";

    try {
        auditRows = await apiRequest("/api/auditlogs" + query);
        renderAuditTable();
    } catch (err) {
        showAlert(err.message, "danger");
    }
}

function getActionBadge(action) {
    if (action === "FailedLogin" || action === "AccountLocked" || action === "Delete") {
        return `<span class="badge bg-danger">${escapeHtml(action)}</span>`;
    }
    if (action === "Create" || action === "Login" || action === "Convert" || action === "Complete") {
        return `<span class="badge bg-success">${escapeHtml(action)}</span>`;
    }
    if (action === "Update" || action === "RoleChange" || action === "PasswordReset") {
        return `<span class="badge bg-warning text-dark">${escapeHtml(action)}</span>`;
    }
    return `<span class="badge bg-secondary">${escapeHtml(action)}</span>`;
}

function renderAuditTable() {
    const tbody = document.getElementById("auditTableBody");
    if (auditRows.length === 0) {
        tbody.innerHTML = `<tr><td colspan="7" class="text-center text-muted py-4">No audit entries found.</td></tr>`;
        return;
    }

    let html = "";
    for (let i = 0; i < auditRows.length; i++) {
        const log = auditRows[i];
        html += `
            <tr>
                <td class="text-nowrap">${formatDateTime(log.createdDate)}</td>
                <td>
                    <div class="fw-semibold">${escapeHtml(log.userName)}</div>
                    <div class="text-muted">${escapeHtml(log.userEmail)}</div>
                </td>
                <td>${getActionBadge(log.action)}</td>
                <td><span class="badge bg-light text-dark border">${escapeHtml(log.module)}</span></td>
                <td><code>${escapeHtml(log.recordId || "-")}</code></td>
                <td>${escapeHtml(log.ipAddress || "-")}</td>
                <td class="text-end">
                    <button class="btn btn-sm btn-outline-info" onclick="openAuditDetail(${log.auditLogId})">Inspect</button>
                </td>
            </tr>
        `;
    }
    tbody.innerHTML = html;
}

function formatJsonBlock(rawText) {
    if (!rawText) return "None";
    try {
        const parsed = JSON.parse(rawText);
        return JSON.stringify(parsed, null, 2);
    } catch {
        return rawText;
    }
}

function openAuditDetail(id) {
    let entry = null;
    for (let i = 0; i < auditRows.length; i++) {
        if (auditRows[i].auditLogId === id) {
            entry = auditRows[i];
            break;
        }
    }
    if (!entry) return;

    document.getElementById("auditDetailBody").innerHTML = `
        <div class="row g-2 small mb-3">
            <div class="col-md-6"><strong>User:</strong> ${escapeHtml(entry.userName)} (${escapeHtml(entry.userEmail)})</div>
            <div class="col-md-6"><strong>Timestamp:</strong> ${formatDateTime(entry.createdDate)}</div>
            <div class="col-md-4"><strong>Action:</strong> ${getActionBadge(entry.action)}</div>
            <div class="col-md-4"><strong>Module:</strong> ${escapeHtml(entry.module)}</div>
            <div class="col-md-4"><strong>Record ID:</strong> ${escapeHtml(entry.recordId || "-")}</div>
        </div>
        <div class="row g-3">
            <div class="col-md-6">
                <div class="fw-semibold small mb-1 text-danger">Old Value</div>
                <pre class="bg-light border rounded p-2 small mb-0" style="max-height: 260px; overflow: auto;">${escapeHtml(formatJsonBlock(entry.oldValue))}</pre>
            </div>
            <div class="col-md-6">
                <div class="fw-semibold small mb-1 text-success">New Value</div>
                <pre class="bg-light border rounded p-2 small mb-0" style="max-height: 260px; overflow: auto;">${escapeHtml(formatJsonBlock(entry.newValue))}</pre>
            </div>
        </div>
    `;
    auditDetailModal.show();
}