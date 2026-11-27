let leadModal = null;
let leadDetailsModal = null;
let convertModal = null;
let leadList = [];

document.addEventListener("DOMContentLoaded", async () => {
    const user = await initAuthenticatedPage("leads");
    if (!user) return;

    leadModal = new bootstrap.Modal(document.getElementById("leadModal"));
    leadDetailsModal = new bootstrap.Modal(document.getElementById("leadDetailsModal"));
    convertModal = new bootstrap.Modal(document.getElementById("convertModal"));

    await loadAssignees();
    await loadLeads();

    document.getElementById("addLeadBtn").addEventListener("click", openCreateLead);
    document.getElementById("searchBtn").addEventListener("click", loadLeads);
    document.getElementById("resetBtn").addEventListener("click", () => {
        document.getElementById("searchInput").value = "";
        document.getElementById("statusFilter").value = "";
        document.getElementById("assigneeFilter").value = "";
        loadLeads();
    });
    document.getElementById("searchInput").addEventListener("keydown", (e) => {
        if (e.key === "Enter") loadLeads();
    });

    document.getElementById("leadForm").addEventListener("submit", handleSaveLead);
    document.getElementById("convertForm").addEventListener("submit", handleConvertLead);

    document.getElementById("createOppCheck").addEventListener("change", (e) => {
        document.getElementById("oppFieldsGroup").classList.toggle("d-none", !e.target.checked);
    });
});

async function loadAssignees() {
    try {
        const users = await apiRequest("/api/auth/assignees");
        const formSelect = document.getElementById("assignedTo");
        const filterSelect = document.getElementById("assigneeFilter");

        let optionsHtml = "";
        for (let i = 0; i < users.length; i++) {
            const u = users[i];
            optionsHtml += `<option value="${escapeHtml(u.id)}">${escapeHtml(u.fullName)}</option>`;
        }

        formSelect.innerHTML = optionsHtml;
        filterSelect.innerHTML = `<option value="">All Executives</option>` + optionsHtml;

        if (window.currentUser.role === "SalesExecutive") {
            formSelect.value = window.currentUser.id;
            formSelect.disabled = true;
            filterSelect.classList.add("d-none");
        }
    } catch (err) {
        showAlert(err.message, "danger");
    }
}

async function loadLeads() {
    const search = document.getElementById("searchInput").value.trim();
    const status = document.getElementById("statusFilter").value;
    const assignedTo = document.getElementById("assigneeFilter").value;

    const params = new URLSearchParams();
    if (search) params.append("search", search);
    if (status) params.append("status", status);
    if (assignedTo) params.append("assignedTo", assignedTo);

    const query = params.toString() ? "?" + params.toString() : "";

    try {
        leadList = await apiRequest("/api/leads" + query);
        renderLeadsTable();
    } catch (err) {
        showAlert(err.message, "danger");
    }
}

function getLeadStatusBadge(status) {
    const colors = {
        New: "bg-primary",
        Contacted: "bg-info text-dark",
        Qualified: "bg-warning text-dark",
        Unqualified: "bg-secondary",
        Converted: "bg-success",
        Lost: "bg-danger"
    };
    return `<span class="badge ${colors[status] || "bg-secondary"}">${escapeHtml(status)}</span>`;
}

function renderLeadsTable() {
    const tbody = document.getElementById("leadsTableBody");
    if (leadList.length === 0) {
        tbody.innerHTML = `<tr><td colspan="9" class="text-center text-muted py-4">No leads found.</td></tr>`;
        return;
    }

    let html = "";
    for (let i = 0; i < leadList.length; i++) {
        const l = leadList[i];
        const canConvert = l.status === "Qualified";
        const isConverted = l.status === "Converted";

        html += `
            <tr>
                <td class="fw-semibold">${escapeHtml(l.leadCode)}</td>
                <td>
                    <div>${escapeHtml(l.leadName)}</div>
                    <div class="small text-muted">${escapeHtml(l.email)} · ${escapeHtml(l.phone)}</div>
                </td>
                <td>${escapeHtml(l.companyName || "-")}</td>
                <td>${escapeHtml(l.source)}</td>
                <td>${formatCurrency(l.expectedValue)}</td>
                <td>${getLeadStatusBadge(l.status)}</td>
                <td>${escapeHtml(l.priority)}</td>
                <td>${escapeHtml(l.assignedToName)}</td>
                <td class="text-end text-nowrap">
                    <button class="btn btn-sm btn-outline-info me-1" onclick="viewLead(${l.leadId})">View</button>
                    ${canConvert ? `<button class="btn btn-sm btn-success me-1" onclick="openConvertModal(${l.leadId})">Convert</button>` : ""}
                    ${!isConverted ? `<button class="btn btn-sm btn-outline-primary me-1" onclick="editLead(${l.leadId})">Edit</button>` : ""}
                    <button class="btn btn-sm btn-outline-danger" onclick="deleteLead(${l.leadId}, '${escapeHtml(l.leadName)}')">Delete</button>
                </td>
            </tr>
        `;
    }
    tbody.innerHTML = html;
}

function openCreateLead() {
    const form = document.getElementById("leadForm");
    form.reset();
    clearFormErrors(form);

    document.getElementById("leadId").value = "";
    document.getElementById("leadModalTitle").textContent = "Add Lead";
    document.getElementById("status").value = "New";
    document.getElementById("priority").value = "Medium";
    if (window.currentUser) {
        document.getElementById("assignedTo").value = window.currentUser.id;
    }
    leadModal.show();
}

function editLead(id) {
    let lead = null;
    for (let i = 0; i < leadList.length; i++) {
        if (leadList[i].leadId === id) {
            lead = leadList[i];
            break;
        }
    }
    if (!lead) return;

    const form = document.getElementById("leadForm");
    clearFormErrors(form);

    document.getElementById("leadId").value = lead.leadId;
    document.getElementById("leadModalTitle").textContent = `Edit Lead (${lead.leadCode})`;
    document.getElementById("leadName").value = lead.leadName || "";
    document.getElementById("companyName").value = lead.companyName || "";
    document.getElementById("email").value = lead.email || "";
    document.getElementById("phone").value = lead.phone || "";
    document.getElementById("source").value = lead.source || "Website";
    document.getElementById("status").value = lead.status || "New";
    document.getElementById("priority").value = lead.priority || "Medium";
    document.getElementById("expectedValue").value = lead.expectedValue || 0;
    document.getElementById("assignedTo").value = lead.assignedTo || "";
    document.getElementById("notes").value = lead.notes || "";

    leadModal.show();
}

async function viewLead(id) {
    try {
        const l = await apiRequest(`/api/leads/${id}`);
        const followUps = l.followUps || [];
        const activities = l.activities || [];

        let followUpsHtml = `<p class="text-muted small mb-0">No follow-ups scheduled.</p>`;
        if (followUps.length > 0) {
            followUpsHtml = `<ul class="list-group list-group-flush small">`;
            for (let i = 0; i < followUps.length; i++) {
                const f = followUps[i];
                followUpsHtml += `<li class="list-group-item px-0 d-flex justify-content-between">
                    <span>${escapeHtml(f.subject)} (${escapeHtml(f.followUpType)})</span>
                    <span>${formatDate(f.followUpDate)} - <strong>${escapeHtml(f.status)}</strong></span>
                </li>`;
            }
            followUpsHtml += `</ul>`;
        }

        let activitiesHtml = `<p class="text-muted small mb-0">No activities logged.</p>`;
        if (activities.length > 0) {
            activitiesHtml = `<ul class="list-group list-group-flush small">`;
            for (let i = 0; i < activities.length; i++) {
                const a = activities[i];
                activitiesHtml += `<li class="list-group-item px-0 d-flex justify-content-between">
                    <span><strong>${escapeHtml(a.activityType)}:</strong> ${escapeHtml(a.subject)}</span>
                    <span>${formatDate(a.activityDate)}</span>
                </li>`;
            }
            activitiesHtml += `</ul>`;
        }

        document.getElementById("leadDetailsBody").innerHTML = `
            <div class="row g-2 mb-3 small">
                <div class="col-md-6"><strong>Code:</strong> ${escapeHtml(l.leadCode)}</div>
                <div class="col-md-6"><strong>Status:</strong> ${getLeadStatusBadge(l.status)}</div>
                <div class="col-md-6"><strong>Name:</strong> ${escapeHtml(l.leadName)}</div>
                <div class="col-md-6"><strong>Company:</strong> ${escapeHtml(l.companyName || "-")}</div>
                <div class="col-md-6"><strong>Email:</strong> ${escapeHtml(l.email)}</div>
                <div class="col-md-6"><strong>Phone:</strong> ${escapeHtml(l.phone)}</div>
                <div class="col-md-6"><strong>Source:</strong> ${escapeHtml(l.source)}</div>
                <div class="col-md-6"><strong>Priority:</strong> ${escapeHtml(l.priority)}</div>
                <div class="col-md-6"><strong>Expected Value:</strong> ${formatCurrency(l.expectedValue)}</div>
                <div class="col-md-6"><strong>Assigned To:</strong> ${escapeHtml(l.assignedToName)}</div>
                <div class="col-12"><strong>Notes:</strong> ${escapeHtml(l.notes || "-")}</div>
            </div>
            <hr>
            <h6 class="fw-semibold">Follow-Ups</h6>
            ${followUpsHtml}
            <hr>
            <h6 class="fw-semibold">Activity History</h6>
            ${activitiesHtml}
        `;
        leadDetailsModal.show();
    } catch (err) {
        showAlert(err.message, "danger");
    }
}

async function handleSaveLead(e) {
    e.preventDefault();
    const form = e.target;
    clearFormErrors(form);

    const id = document.getElementById("leadId").value;
    const leadName = document.getElementById("leadName").value.trim();
    const email = document.getElementById("email").value.trim();
    const phone = document.getElementById("phone").value.trim();
    const expectedValue = Number(document.getElementById("expectedValue").value);

    let isValid = true;
    if (!leadName) {
        isValid = setFieldError("leadName", "Lead Name is required.");
    }
    if (!email || !isValidEmail(email)) {
        isValid = setFieldError("email", "Enter a valid email address.");
    }
    if (!phone || !isValidPhone(phone)) {
        isValid = setFieldError("phone", "Enter a valid 10-digit phone number.");
    }
    if (isNaN(expectedValue) || expectedValue < 0) {
        isValid = setFieldError("expectedValue", "Expected value cannot be negative.");
    }

    if (!isValid) return;

    const payload = {
        leadName,
        companyName: document.getElementById("companyName").value.trim() || null,
        email,
        phone,
        source: document.getElementById("source").value,
        status: document.getElementById("status").value,
        priority: document.getElementById("priority").value,
        expectedValue,
        assignedTo: document.getElementById("assignedTo").value || null,
        notes: document.getElementById("notes").value.trim() || null
    };

    const btn = document.getElementById("saveLeadBtn");
    btn.disabled = true;

    try {
        if (id) {
            await apiRequest(`/api/leads/${id}`, "PUT", payload);
            showAlert("Lead updated successfully.", "success");
        } else {
            await apiRequest("/api/leads", "POST", payload);
            showAlert("Lead created successfully.", "success");
        }
        leadModal.hide();
        await loadLeads();
    } catch (err) {
        showAlert(err.message, "danger");
    } finally {
        btn.disabled = false;
    }
}

function openConvertModal(id) {
    let lead = null;
    for (let i = 0; i < leadList.length; i++) {
        if (leadList[i].leadId === id) {
            lead = leadList[i];
            break;
        }
    }
    if (!lead) return;

    const form = document.getElementById("convertForm");
    clearFormErrors(form);

    document.getElementById("convertLeadId").value = lead.leadId;
    document.getElementById("convertSummary").textContent =
        `Convert "${lead.leadName}" (${lead.companyName || lead.email}) into an active Customer.`;
    document.getElementById("createOppCheck").checked = true;
    document.getElementById("oppFieldsGroup").classList.remove("d-none");
    document.getElementById("convertOppName").value = `${lead.companyName || lead.leadName} Deal`;
    document.getElementById("convertAmount").value = lead.expectedValue > 0 ? lead.expectedValue : 50000;
    document.getElementById("convertProb").value = 30;

    const nextMonth = new Date();
    nextMonth.setDate(nextMonth.getDate() + 30);
    document.getElementById("convertCloseDate").value = toInputDate(nextMonth.toISOString());

    convertModal.show();
}

async function handleConvertLead(e) {
    e.preventDefault();
    const form = e.target;
    clearFormErrors(form);

    const id = document.getElementById("convertLeadId").value;
    const createOpportunity = document.getElementById("createOppCheck").checked;
    const oppName = document.getElementById("convertOppName").value.trim();
    const amount = Number(document.getElementById("convertAmount").value);
    const probability = Number(document.getElementById("convertProb").value);
    const closeDate = document.getElementById("convertCloseDate").value;

    if (createOpportunity) {
        let valid = true;
        if (!oppName) valid = setFieldError("convertOppName", "Opportunity name is required.");
        if (isNaN(amount) || amount <= 0) valid = setFieldError("convertAmount", "Opportunity Amount must be greater than 0.");
        if (isNaN(probability) || probability < 0 || probability > 100) valid = setFieldError("convertProb", "Probability must be between 0 and 100.");
        if (!closeDate || isDateBeforeToday(closeDate)) valid = setFieldError("convertCloseDate", "Expected Close Date cannot be in the past.");
        if (!valid) return;
    }

    const payload = {
        createOpportunity,
        opportunityName: oppName,
        amount: createOpportunity ? amount : null,
        probability,
        expectedCloseDate: createOpportunity ? closeDate : null
    };

    const btn = document.getElementById("confirmConvertBtn");
    btn.disabled = true;

    try {
        const res = await apiRequest(`/api/leads/${id}/convert`, "POST", payload);
        showAlert(`Lead converted! Customer Code: ${res.customerCode}`, "success");
        convertModal.hide();
        await loadLeads();
    } catch (err) {
        showAlert(err.message, "danger");
    } finally {
        btn.disabled = false;
    }
}

async function deleteLead(id, name) {
    if (!confirm(`Delete lead "${name}"?`)) return;

    try {
        await apiRequest(`/api/leads/${id}`, "DELETE");
        showAlert("Lead deleted.", "warning");
        await loadLeads();
    } catch (err) {
        showAlert(err.message, "danger");
    }
}