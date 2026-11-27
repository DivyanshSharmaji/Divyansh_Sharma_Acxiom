let activityModal = null;
let activityList = [];

document.addEventListener("DOMContentLoaded", async () => {
    const user = await initAuthenticatedPage("activities");
    if (!user) return;

    activityModal = new bootstrap.Modal(document.getElementById("activityModal"));

    await Promise.all([loadDropdowns(), loadAssignees()]);
    await loadActivities();

    document.getElementById("addActivityBtn").addEventListener("click", openCreateActivity);
    document.getElementById("searchBtn").addEventListener("click", loadActivities);
    document.getElementById("resetBtn").addEventListener("click", () => {
        document.getElementById("searchInput").value = "";
        document.getElementById("typeFilter").value = "";
        document.getElementById("statusFilter").value = "";
        document.getElementById("dateFilter").value = "";
        document.getElementById("assigneeFilter").value = "";
        loadActivities();
    });
    document.getElementById("searchInput").addEventListener("keydown", (e) => {
        if (e.key === "Enter") loadActivities();
    });

    document.getElementById("activityForm").addEventListener("submit", handleSaveActivity);
});

async function loadDropdowns() {
    try {
        const [customers, leads] = await Promise.all([
            apiRequest("/api/customers"),
            apiRequest("/api/leads")
        ]);

        let custHtml = `<option value="">-- None --</option>`;
        for (let i = 0; i < customers.length; i++) {
            const c = customers[i];
            custHtml += `<option value="${c.customerId}">${escapeHtml(c.customerName)} (${escapeHtml(c.customerCode)})</option>`;
        }
        document.getElementById("customerId").innerHTML = custHtml;

        let leadHtml = `<option value="">-- None --</option>`;
        for (let i = 0; i < leads.length; i++) {
            const l = leads[i];
            leadHtml += `<option value="${l.leadId}">${escapeHtml(l.leadName)} (${escapeHtml(l.leadCode)})</option>`;
        }
        document.getElementById("leadId").innerHTML = leadHtml;
    } catch (err) {
        showAlert(err.message, "danger");
    }
}

async function loadAssignees() {
    try {
        const users = await apiRequest("/api/auth/assignees");
        const formSelect = document.getElementById("assignedTo");
        const filterSelect = document.getElementById("assigneeFilter");

        let html = "";
        for (let i = 0; i < users.length; i++) {
            const u = users[i];
            html += `<option value="${escapeHtml(u.id)}">${escapeHtml(u.fullName)}</option>`;
        }

        formSelect.innerHTML = html;
        filterSelect.innerHTML = `<option value="">All Executives</option>` + html;

        if (window.currentUser.role === "SalesExecutive") {
            formSelect.value = window.currentUser.id;
            formSelect.disabled = true;
            filterSelect.classList.add("d-none");
        }
    } catch (err) {
        showAlert(err.message, "danger");
    }
}

async function loadActivities() {
    const search = document.getElementById("searchInput").value.trim();
    const type = document.getElementById("typeFilter").value;
    const status = document.getElementById("statusFilter").value;
    const date = document.getElementById("dateFilter").value;
    const assignedTo = document.getElementById("assigneeFilter").value;

    const params = new URLSearchParams();
    if (search) params.append("search", search);
    if (type) params.append("type", type);
    if (status) params.append("status", status);
    if (date) params.append("date", date);
    if (assignedTo) params.append("assignedTo", assignedTo);

    const query = params.toString() ? "?" + params.toString() : "";

    try {
        activityList = await apiRequest("/api/activities" + query);
        renderActivitiesTable();
    } catch (err) {
        showAlert(err.message, "danger");
    }
}

function getActivityTypeBadge(type) {
    const colors = {
        Call: "bg-primary",
        Meeting: "bg-info text-dark",
        Email: "bg-warning text-dark",
        Task: "bg-dark"
    };
    return `<span class="badge ${colors[type] || "bg-secondary"}">${escapeHtml(type)}</span>`;
}

function getActivityStatusBadge(status) {
    if (status === "Completed") return `<span class="badge bg-success">Completed</span>`;
    if (status === "Pending") return `<span class="badge bg-warning text-dark">Pending</span>`;
    return `<span class="badge bg-secondary">${escapeHtml(status)}</span>`;
}

function renderActivitiesTable() {
    const tbody = document.getElementById("activitiesTableBody");
    if (activityList.length === 0) {
        tbody.innerHTML = `<tr><td colspan="7" class="text-center text-muted py-4">No activities found.</td></tr>`;
        return;
    }

    let html = "";
    for (let i = 0; i < activityList.length; i++) {
        const a = activityList[i];
        html += `
            <tr>
                <td>${getActivityTypeBadge(a.activityType)}</td>
                <td>
                    <div class="fw-semibold">${escapeHtml(a.subject)}</div>
                    ${a.description ? `<div class="small text-muted">${escapeHtml(a.description)}</div>` : ""}
                </td>
                <td>${escapeHtml(a.relatedTo)}</td>
                <td>${formatDate(a.activityDate)}</td>
                <td>${getActivityStatusBadge(a.status)}</td>
                <td>${escapeHtml(a.assignedToName)}</td>
                <td class="text-end text-nowrap">
                    <button class="btn btn-sm btn-outline-primary me-1" onclick="editActivity(${a.activityId})">Edit</button>
                    <button class="btn btn-sm btn-outline-danger" onclick="deleteActivity(${a.activityId}, '${escapeHtml(a.subject)}')">Delete</button>
                </td>
            </tr>
        `;
    }
    tbody.innerHTML = html;
}

function openCreateActivity() {
    const form = document.getElementById("activityForm");
    form.reset();
    clearFormErrors(form);
    document.getElementById("activityRelationError").classList.add("d-none");

    document.getElementById("activityId").value = "";
    document.getElementById("activityModalTitle").textContent = "Log Activity";
    document.getElementById("activityType").value = "Call";
    document.getElementById("status").value = "Completed";
    document.getElementById("activityDate").value = todayInputDate();

    if (window.currentUser) {
        document.getElementById("assignedTo").value = window.currentUser.id;
    }
    activityModal.show();
}

function editActivity(id) {
    let item = null;
    for (let i = 0; i < activityList.length; i++) {
        if (activityList[i].activityId === id) {
            item = activityList[i];
            break;
        }
    }
    if (!item) return;

    const form = document.getElementById("activityForm");
    clearFormErrors(form);
    document.getElementById("activityRelationError").classList.add("d-none");

    document.getElementById("activityId").value = item.activityId;
    document.getElementById("activityModalTitle").textContent = "Edit Activity";
    document.getElementById("activityType").value = item.activityType || "Call";
    document.getElementById("subject").value = item.subject || "";
    document.getElementById("status").value = item.status || "Completed";
    document.getElementById("customerId").value = item.customerId || "";
    document.getElementById("leadId").value = item.leadId || "";
    document.getElementById("activityDate").value = toInputDate(item.activityDate);
    document.getElementById("assignedTo").value = item.assignedTo || "";
    document.getElementById("description").value = item.description || "";

    activityModal.show();
}

async function handleSaveActivity(e) {
    e.preventDefault();
    const form = e.target;
    clearFormErrors(form);

    const relationError = document.getElementById("activityRelationError");
    relationError.classList.add("d-none");

    const id = document.getElementById("activityId").value;
    const activityType = document.getElementById("activityType").value;
    const subject = document.getElementById("subject").value.trim();
    const status = document.getElementById("status").value;
    const customerVal = document.getElementById("customerId").value;
    const leadVal = document.getElementById("leadId").value;
    const activityDate = document.getElementById("activityDate").value;

    let isValid = true;
    if (!subject) {
        isValid = setFieldError("subject", "Subject is required.");
    } else if (subject.length > 150) {
        isValid = setFieldError("subject", "Subject cannot exceed 150 characters.");
    }

    if (!customerVal && !leadVal) {
        relationError.textContent = "Select at least a Customer or a Lead for this activity.";
        relationError.classList.remove("d-none");
        isValid = false;
    }

    if (!activityDate) {
        isValid = setFieldError("activityDate", "Activity date is required.");
    }

    if (!isValid) return;

    const payload = {
        activityType,
        subject,
        description: document.getElementById("description").value.trim() || null,
        activityDate,
        customerId: customerVal ? Number(customerVal) : null,
        leadId: leadVal ? Number(leadVal) : null,
        status,
        assignedTo: document.getElementById("assignedTo").value || null
    };

    const btn = document.getElementById("saveActivityBtn");
    btn.disabled = true;

    try {
        if (id) {
            await apiRequest(`/api/activities/${id}`, "PUT", payload);
            showAlert("Activity updated successfully.", "success");
        } else {
            await apiRequest("/api/activities", "POST", payload);
            showAlert("Activity logged successfully.", "success");
        }
        activityModal.hide();
        await loadActivities();
    } catch (err) {
        showAlert(err.message, "danger");
    } finally {
        btn.disabled = false;
    }
}

async function deleteActivity(id, subject) {
    if (!confirm(`Delete activity "${subject}"?`)) return;

    try {
        await apiRequest(`/api/activities/${id}`, "DELETE");
        showAlert("Activity deleted.", "warning");
        await loadActivities();
    } catch (err) {
        showAlert(err.message, "danger");
    }
}