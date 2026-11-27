let oppModal = null;
let oppDetailsModal = null;
let oppList = [];

document.addEventListener("DOMContentLoaded", async () => {
    const user = await initAuthenticatedPage("opportunities");
    if (!user) return;

    oppModal = new bootstrap.Modal(document.getElementById("oppModal"));
    oppDetailsModal = new bootstrap.Modal(document.getElementById("oppDetailsModal"));

    await Promise.all([loadCustomersDropdown(), loadAssignees()]);
    await loadOpportunities();

    document.getElementById("addOppBtn").addEventListener("click", openCreateOpp);
    document.getElementById("searchBtn").addEventListener("click", loadOpportunities);
    document.getElementById("resetBtn").addEventListener("click", () => {
        document.getElementById("searchInput").value = "";
        document.getElementById("stageFilter").value = "";
        document.getElementById("statusFilter").value = "";
        loadOpportunities();
    });
    document.getElementById("searchInput").addEventListener("keydown", (e) => {
        if (e.key === "Enter") loadOpportunities();
    });

    document.getElementById("amount").addEventListener("input", updateWeightedPreview);
    document.getElementById("probability").addEventListener("input", updateWeightedPreview);
    document.getElementById("stage").addEventListener("change", () => {
        const stage = document.getElementById("stage").value;
        if (stage === "Won") document.getElementById("probability").value = 100;
        else if (stage === "Lost") document.getElementById("probability").value = 0;
        updateWeightedPreview();
    });

    document.getElementById("oppForm").addEventListener("submit", handleSaveOpp);
});

async function loadCustomersDropdown() {
    try {
        const customers = await apiRequest("/api/customers");
        const select = document.getElementById("customerId");
        let html = `<option value="">-- Select Customer --</option>`;

        for (let i = 0; i < customers.length; i++) {
            const c = customers[i];
            html += `<option value="${c.customerId}">${escapeHtml(c.customerName)} (${escapeHtml(c.customerCode)})</option>`;
        }
        select.innerHTML = html;
    } catch (err) {
        showAlert(err.message, "danger");
    }
}

async function loadAssignees() {
    try {
        const users = await apiRequest("/api/auth/assignees");
        const select = document.getElementById("assignedTo");
        let html = "";

        for (let i = 0; i < users.length; i++) {
            const u = users[i];
            html += `<option value="${escapeHtml(u.id)}">${escapeHtml(u.fullName)}</option>`;
        }
        select.innerHTML = html;

        if (window.currentUser.role === "SalesExecutive") {
            select.value = window.currentUser.id;
            select.disabled = true;
        }
    } catch (err) {
        showAlert(err.message, "danger");
    }
}

async function loadOpportunities() {
    const search = document.getElementById("searchInput").value.trim();
    const stage = document.getElementById("stageFilter").value;
    const status = document.getElementById("statusFilter").value;

    const params = new URLSearchParams();
    if (search) params.append("search", search);
    if (stage) params.append("stage", stage);
    if (status) params.append("status", status);

    const query = params.toString() ? "?" + params.toString() : "";

    try {
        oppList = await apiRequest("/api/opportunities" + query);
        renderOpportunitiesTable();
    } catch (err) {
        showAlert(err.message, "danger");
    }
}

function getStageBadge(stage) {
    const colors = {
        Qualification: "bg-secondary",
        Proposal: "bg-primary",
        Negotiation: "bg-warning text-dark",
        Won: "bg-success",
        Lost: "bg-danger"
    };
    return `<span class="badge ${colors[stage] || "bg-secondary"}">${escapeHtml(stage)}</span>`;
}

function renderOpportunitiesTable() {
    const tbody = document.getElementById("oppsTableBody");
    if (oppList.length === 0) {
        tbody.innerHTML = `<tr><td colspan="9" class="text-center text-muted py-4">No opportunities found.</td></tr>`;
        return;
    }

    let html = "";
    for (let i = 0; i < oppList.length; i++) {
        const o = oppList[i];
        html += `
            <tr>
                <td class="fw-semibold">${escapeHtml(o.opportunityName)}</td>
                <td>${escapeHtml(o.customerName)}</td>
                <td>${getStageBadge(o.stage)}</td>
                <td>${formatCurrency(o.amount)}</td>
                <td>${o.probability}%</td>
                <td class="fw-semibold text-success">${formatCurrency(o.weightedPipeline)}</td>
                <td>${formatDate(o.expectedCloseDate)}</td>
                <td>${escapeHtml(o.assignedToName)}</td>
                <td class="text-end text-nowrap">
                    <button class="btn btn-sm btn-outline-info me-1" onclick="viewOpp(${o.opportunityId})">View</button>
                    <button class="btn btn-sm btn-outline-primary me-1" onclick="editOpp(${o.opportunityId})">Edit</button>
                    <button class="btn btn-sm btn-outline-danger" onclick="deleteOpp(${o.opportunityId}, '${escapeHtml(o.opportunityName)}')">Delete</button>
                </td>
            </tr>
        `;
    }
    tbody.innerHTML = html;
}

function updateWeightedPreview() {
    const amount = Number(document.getElementById("amount").value || 0);
    const prob = Number(document.getElementById("probability").value || 0);
    const weighted = (amount * prob) / 100;
    document.getElementById("weightedPreview").textContent = formatCurrency(weighted);
}

function openCreateOpp() {
    const form = document.getElementById("oppForm");
    form.reset();
    clearFormErrors(form);

    document.getElementById("opportunityId").value = "";
    document.getElementById("oppModalTitle").textContent = "Add Opportunity";
    document.getElementById("stage").value = "Qualification";
    document.getElementById("probability").value = 30;
    document.getElementById("expectedCloseDate").value = todayInputDate();
    if (window.currentUser) {
        document.getElementById("assignedTo").value = window.currentUser.id;
    }
    updateWeightedPreview();
    oppModal.show();
}

function editOpp(id) {
    let opp = null;
    for (let i = 0; i < oppList.length; i++) {
        if (oppList[i].opportunityId === id) {
            opp = oppList[i];
            break;
        }
    }
    if (!opp) return;

    const form = document.getElementById("oppForm");
    clearFormErrors(form);

    document.getElementById("opportunityId").value = opp.opportunityId;
    document.getElementById("oppModalTitle").textContent = "Edit Opportunity";
    document.getElementById("opportunityName").value = opp.opportunityName || "";
    document.getElementById("customerId").value = opp.customerId || "";
    document.getElementById("amount").value = opp.amount;
    document.getElementById("stage").value = opp.stage || "Qualification";
    document.getElementById("probability").value = opp.probability;
    document.getElementById("expectedCloseDate").value = toInputDate(opp.expectedCloseDate);
    document.getElementById("assignedTo").value = opp.assignedTo || "";
    document.getElementById("notes").value = opp.notes || "";

    updateWeightedPreview();
    oppModal.show();
}

async function viewOpp(id) {
    try {
        const o = await apiRequest(`/api/opportunities/${id}`);
        document.getElementById("oppDetailsBody").innerHTML = `
            <div class="row g-2 small">
                <div class="col-12"><strong>Opportunity:</strong> ${escapeHtml(o.opportunityName)}</div>
                <div class="col-6"><strong>Customer:</strong> ${escapeHtml(o.customerName)}</div>
                <div class="col-6"><strong>Stage:</strong> ${getStageBadge(o.stage)}</div>
                <div class="col-6"><strong>Amount:</strong> ${formatCurrency(o.amount)}</div>
                <div class="col-6"><strong>Probability:</strong> ${o.probability}%</div>
                <div class="col-6"><strong>Weighted Value:</strong> <strong class="text-success">${formatCurrency(o.weightedPipeline)}</strong></div>
                <div class="col-6"><strong>Expected Close:</strong> ${formatDate(o.expectedCloseDate)}</div>
                <div class="col-6"><strong>Status:</strong> ${escapeHtml(o.status)}</div>
                <div class="col-6"><strong>Assigned To:</strong> ${escapeHtml(o.assignedToName)}</div>
                <div class="col-12"><strong>Notes:</strong> ${escapeHtml(o.notes || "-")}</div>
            </div>
        `;
        oppDetailsModal.show();
    } catch (err) {
        showAlert(err.message, "danger");
    }
}

async function handleSaveOpp(e) {
    e.preventDefault();
    const form = e.target;
    clearFormErrors(form);

    const id = document.getElementById("opportunityId").value;
    const opportunityName = document.getElementById("opportunityName").value.trim();
    const customerId = Number(document.getElementById("customerId").value);
    const amount = Number(document.getElementById("amount").value);
    const stage = document.getElementById("stage").value;
    const probability = Number(document.getElementById("probability").value);
    const expectedCloseDate = document.getElementById("expectedCloseDate").value;
    const isActive = stage !== "Won" && stage !== "Lost";

    let isValid = true;
    if (!opportunityName) {
        isValid = setFieldError("opportunityName", "Opportunity Name is required.");
    }
    if (!customerId) {
        isValid = setFieldError("customerId", "Select a customer.");
    }
    if (isNaN(amount) || amount < 0 || (isActive && amount <= 0)) {
        isValid = setFieldError("amount", "Opportunity Amount must be greater than 0.");
    }
    if (isNaN(probability) || probability < 0 || probability > 100) {
        isValid = setFieldError("probability", "Probability must be between 0 and 100.");
    }
    if (!expectedCloseDate) {
        isValid = setFieldError("expectedCloseDate", "Expected Close Date is required.");
    } else if (isActive && isDateBeforeToday(expectedCloseDate)) {
        isValid = setFieldError("expectedCloseDate", "Expected Close Date cannot be in the past.");
    }

    if (!isValid) return;

    const payload = {
        opportunityName,
        customerId,
        amount,
        stage,
        probability,
        expectedCloseDate,
        assignedTo: document.getElementById("assignedTo").value || null,
        notes: document.getElementById("notes").value.trim() || null
    };

    const btn = document.getElementById("saveOppBtn");
    btn.disabled = true;

    try {
        if (id) {
            await apiRequest(`/api/opportunities/${id}`, "PUT", payload);
            showAlert("Opportunity updated successfully.", "success");
        } else {
            await apiRequest("/api/opportunities", "POST", payload);
            showAlert("Opportunity created successfully.", "success");
        }
        oppModal.hide();
        await loadOpportunities();
    } catch (err) {
        showAlert(err.message, "danger");
    } finally {
        btn.disabled = false;
    }
}

async function deleteOpp(id, name) {
    if (!confirm(`Delete opportunity "${name}"?`)) return;

    try {
        await apiRequest(`/api/opportunities/${id}`, "DELETE");
        showAlert("Opportunity deleted.", "warning");
        await loadOpportunities();
    } catch (err) {
        showAlert(err.message, "danger");
    }
}