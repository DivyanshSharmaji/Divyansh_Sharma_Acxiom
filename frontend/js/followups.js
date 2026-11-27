let followUpModal = null;
let followUpList = [];

document.addEventListener("DOMContentLoaded", async () => {
    const user = await initAuthenticatedPage("followups");
    if (!user) return;

    followUpModal = new bootstrap.Modal(document.getElementById("followUpModal"));

    await Promise.all([loadDropdowns(), loadAssignees()]);
    await loadFollowUps();

    document.getElementById("addFollowUpBtn").addEventListener("click", openCreateFollowUp);
    document.getElementById("searchBtn").addEventListener("click", loadFollowUps);
    document.getElementById("resetBtn").addEventListener("click", () => {
        document.getElementById("searchInput").value = "";
        document.getElementById("quickFilter").value = "";
        document.getElementById("statusFilter").value = "";
        document.getElementById("dateFilter").value = "";
        document.getElementById("assigneeFilter").value = "";
        loadFollowUps();
    });
    document.getElementById("searchInput").addEventListener("keydown", (e) => {
        if (e.key === "Enter") loadFollowUps();
    });

    document.getElementById("followUpForm").addEventListener("submit", handleSaveFollowUp);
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

async function loadFollowUps() {
    const search = document.getElementById("searchInput").value.trim();
    const filter = document.getElementById("quickFilter").value;
    const status = document.getElementById("statusFilter").value;
    const date = document.getElementById("dateFilter").value;
    const assignedTo = document.getElementById("assigneeFilter").value;

    const params = new URLSearchParams();
    if (search) params.append("search", search);
    if (filter) params.append("filter", filter);
    if (status) params.append("status", status);
    if (date) params.append("date", date);
    if (assignedTo) params.append("assignedTo", assignedTo);

    const query = params.toString() ? "?" + params.toString() : "";

    try {
        followUpList = await apiRequest("/api/followups" + query);
        renderFollowUpsTable();
    } catch (err) {
        showAlert(err.message, "danger");
    }
}

function getFollowUpStatusBadge(status, isOverdue) {
    if (isOverdue) {
        return `<span class="badge bg-danger">Overdue</span>`;
    }
    const colors = {
        Planned: "bg-primary",
        Completed: "bg-success",
        Missed: "bg-warning text-dark",
        Cancelled: "bg-secondary"
    };
    return `<span class="badge ${colors[status] || "bg-secondary"}">${escapeHtml(status)}</span>`;
}

function renderFollowUpsTable() {
    const tbody = document.getElementById("followUpsTableBody");
    if (followUpList.length === 0) {
        tbody.innerHTML = `<tr><td colspan="7" class="text-center text-muted py-4">No follow-ups found.</td></tr>`;
        return;
    }

    let html = "";
    for (let i = 0; i < followUpList.length; i++) {
        const f = followUpList[i];
        const showCompleteBtn = f.status === "Planned";

        html += `
            <tr>
                <td>
                    <div class="fw-semibold">${escapeHtml(f.subject)}</div>
                    ${f.remarks ? `<div class="small text-muted">${escapeHtml(f.remarks)}</div>` : ""}
                </td>
                <td><span class="badge bg-light text-dark border">${escapeHtml(f.followUpType)}</span></td>
                <td>${escapeHtml(f.relatedTo)}</td>
                <td>${formatDate(f.followUpDate)}</td>
                <td>${getFollowUpStatusBadge(f.status, f.isOverdue)}</td>
                <td>${escapeHtml(f.assignedToName)}</td>
                <td class="text-end text-nowrap">
                    ${showCompleteBtn ? `<button class="btn btn-sm btn-success me-1" onclick="completeFollowUp(${f.followUpId})">Complete</button>` : ""}
                    <button class="btn btn-sm btn-outline-primary me-1" onclick="editFollowUp(${f.followUpId})">Edit</button>
                    <button class="btn btn-sm btn-outline-danger" onclick="deleteFollowUp(${f.followUpId}, '${escapeHtml(f.subject)}')">Delete</button>
                </td>
            </tr>
        `;
    }
    tbody.innerHTML = html;
}

function openCreateFollowUp() {
    const form = document.getElementById("followUpForm");
    form.reset();
    clearFormErrors(form);
    document.getElementById("relationError").classList.add("d-none");

    document.getElementById("followUpId").value = "";
    document.getElementById("followUpModalTitle").textContent = "Schedule Follow-Up";
    document.getElementById("followUpType").value = "Call";
    document.getElementById("status").value = "Planned";
    document.getElementById("followUpDate").value = todayInputDate();

    if (window.currentUser) {
        document.getElementById("assignedTo").value = window.currentUser.id;
    }
    followUpModal.show();
}

function editFollowUp(id) {
    let item = null;
    for (let i = 0; i < followUpList.length; i++) {
        if (followUpList[i].followUpId === id) {
            item = followUpList[i];
            break;
        }
    }
    if (!item) return;

    const form = document.getElementById("followUpForm");
    clearFormErrors(form);
    document.getElementById("relationError").classList.add("d-none");

    document.getElementById("followUpId").value = item.followUpId;
    document.getElementById("followUpModalTitle").textContent = "Edit Follow-Up";
    document.getElementById("subject").value = item.subject || "";
    document.getElementById("followUpType").value = item.followUpType || "Call";
    document.getElementById("status").value = item.status || "Planned";
    document.getElementById("customerId").value = item.customerId || "";
    document.getElementById("leadId").value = item.leadId || "";
    document.getElementById("followUpDate").value = toInputDate(item.followUpDate);
    document.getElementById("assignedTo").value = item.assignedTo || "";
    document.getElementById("remarks").value = item.remarks || "";

    followUpModal.show();
}

async function handleSaveFollowUp(e) {
    e.preventDefault();
    const form = e.target;
    clearFormErrors(form);

    const relationError = document.getElementById("relationError");
    relationError.classList.add("d-none");

    const id = document.getElementById("followUpId").value;
    const subject = document.getElementById("subject").value.trim();
    const followUpType = document.getElementById("followUpType").value;
    const status = document.getElementById("status").value;
    const customerVal = document.getElementById("customerId").value;
    const leadVal = document.getElementById("leadId").value;
    const followUpDate = document.getElementById("followUpDate").value;

    let isValid = true;
    if (!subject) {
        isValid = setFieldError("subject", "Subject is required.");
    } else if (subject.length > 150) {
        isValid = setFieldError("subject", "Subject cannot exceed 150 characters.");
    }

    if (!customerVal && !leadVal) {
        relationError.textContent = "Select at least a Customer or a Lead for this follow-up.";
        relationError.classList.remove("d-none");
        isValid = false;
    }

    if (!followUpDate) {
        isValid = setFieldError("followUpDate", "Follow-up date is required.");
    } else if ((!id || status === "Planned") && isDateBeforeToday(followUpDate)) {
        isValid = setFieldError("followUpDate", "Follow-up date cannot be earlier than today.");
    }

    if (!isValid) return;

    const payload = {
        customerId: customerVal ? Number(customerVal) : null,
        leadId: leadVal ? Number(leadVal) : null,
        followUpDate,
        followUpType,
        subject,
        status,
        assignedTo: document.getElementById("assignedTo").value || null,
        remarks: document.getElementById("remarks").value.trim() || null
    };

    const btn = document.getElementById("saveFollowUpBtn");
    btn.disabled = true;

    try {
        if (id) {
            await apiRequest(`/api/followups/${id}`, "PUT", payload);
            showAlert("Follow-up updated successfully.", "success");
        } else {
            await apiRequest("/api/followups", "POST", payload);
            showAlert("Follow-up scheduled successfully.", "success");
        }
        followUpModal.hide();
        await loadFollowUps();
    } catch (err) {
        showAlert(err.message, "danger");
    } finally {
        btn.disabled = false;
    }
}

async function completeFollowUp(id) {
    try {
        await apiRequest(`/api/followups/${id}/complete`, "POST");
        showAlert("Follow-up marked as Completed.", "success");
        await loadFollowUps();
    } catch (err) {
        showAlert(err.message, "danger");
    }
}

async function deleteFollowUp(id, subject) {
    if (!confirm(`Delete follow-up "${subject}"?`)) return;

    try {
        await apiRequest(`/api/followups/${id}`, "DELETE");
        showAlert("Follow-up deleted.", "warning");
        await loadFollowUps();
    } catch (err) {
        showAlert(err.message, "danger");
    }
}