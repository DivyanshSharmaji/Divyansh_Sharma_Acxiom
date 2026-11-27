document.addEventListener("DOMContentLoaded", () => {
    const loginForm = document.getElementById("loginForm");
    const registerForm = document.getElementById("registerForm");
    const authError = document.getElementById("authError");

    if (loginForm) {
        loginForm.addEventListener("submit", async (e) => {
            e.preventDefault();
            clearFormErrors(loginForm);
            authError.classList.add("d-none");

            const email = document.getElementById("loginEmail").value.trim();
            const password = document.getElementById("loginPassword").value;

            let valid = true;
            if (!email) {
                valid = setFieldError("loginEmail", "Email address is required.");
            } else if (!isValidEmail(email)) {
                valid = setFieldError("loginEmail", "Enter a valid email address.");
            }

            if (!password) {
                valid = setFieldError("loginPassword", "Password is required.");
            }

            if (!valid) return;

            const btn = document.getElementById("loginBtn");
            btn.disabled = true;
            btn.textContent = "Signing in...";

            try {
                await apiRequest("/api/auth/login", "POST", { email, password });
                window.location.href = "dashboard.html";
            } catch (err) {
                authError.textContent = err.message;
                authError.classList.remove("d-none");
            } finally {
                btn.disabled = false;
                btn.textContent = "Sign In";
            }
        });
    }

    if (registerForm) {
        registerForm.addEventListener("submit", async (e) => {
            e.preventDefault();
            clearFormErrors(registerForm);
            authError.classList.add("d-none");

            const fullName = document.getElementById("regFullName").value.trim();
            const email = document.getElementById("regEmail").value.trim();
            const password = document.getElementById("regPassword").value;
            const confirmPassword = document.getElementById("regConfirmPassword").value;

            let valid = true;
            if (!fullName) {
                valid = setFieldError("regFullName", "Full name is required.");
            } else if (fullName.length > 100) {
                valid = setFieldError("regFullName", "Full name cannot exceed 100 characters.");
            }

            if (!email) {
                valid = setFieldError("regEmail", "Email address is required.");
            } else if (!isValidEmail(email)) {
                valid = setFieldError("regEmail", "Enter a valid email address.");
            }

            if (!isStrongPassword(password)) {
                valid = setFieldError(
                    "regPassword",
                    "Password must be at least 8 characters and include uppercase, lowercase, digit, and special character."
                );
            }

            if (password !== confirmPassword) {
                valid = setFieldError("regConfirmPassword", "Passwords do not match.");
            }

            if (!valid) return;

            const btn = document.getElementById("registerBtn");
            btn.disabled = true;
            btn.textContent = "Creating account...";

            try {
                await apiRequest("/api/auth/register", "POST", { fullName, email, password });
                showAlert("Account created! Redirecting to login...", "success");
                setTimeout(() => {
                    window.location.href = "login.html";
                }, 1200);
            } catch (err) {
                authError.textContent = err.message;
                authError.classList.remove("d-none");
            } finally {
                btn.disabled = false;
                btn.textContent = "Register";
            }
        });
    }
});