function clearFormErrors(formElement) {
    const inputs = formElement.querySelectorAll(".is-invalid");
    inputs.forEach(el => el.classList.remove("is-invalid"));

    const feedbacks = formElement.querySelectorAll(".invalid-feedback");
    feedbacks.forEach(el => {
        el.textContent = "";
    });
}

function setFieldError(inputId, message) {
    const input = document.getElementById(inputId);
    if (!input) return false;

    input.classList.add("is-invalid");
    let feedback = input.parentElement.querySelector(".invalid-feedback");
    if (!feedback) {
        feedback = document.createElement("div");
        feedback.className = "invalid-feedback";
        input.parentElement.appendChild(feedback);
    }
    feedback.textContent = message;
    return false;
}

function isValidEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

function isValidPhone(phone) {
    return /^\d{10}$/.test(phone.trim());
}

function isStrongPassword(password) {
    if (!password || password.length < 8) return false;
    const hasUpper = /[A-Z]/.test(password);
    const hasLower = /[a-z]/.test(password);
    const hasDigit = /\d/.test(password);
    const hasSpecial = /[^A-Za-z0-9]/.test(password);
    return hasUpper && hasLower && hasDigit && hasSpecial;
}

function isDateBeforeToday(dateStr) {
    if (!dateStr) return false;
    const selected = new Date(dateStr + "T00:00:00");
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return selected < today;
}