const vehicleOptions = document.querySelectorAll(".vehicle-option");
const serviceOptions = document.querySelectorAll(".service-option");
const form = document.querySelector("#booking-form");
const dateInput = document.querySelector("#service-date");
const summaryVehicle = document.querySelector("#summary-vehicle");
const summaryService = document.querySelector("#summary-service");
const summaryPrice = document.querySelector("#summary-price");
const bookingSuccess = document.querySelector("#booking-success");
const bookingError = document.querySelector("#booking-error");
const bookingBackendNotice = document.querySelector("#booking-backend-notice");
const bookingDisclaimer = document.querySelector("#booking-disclaimer");
const submitButton = form.querySelector('button[type="submit"]');
const mobileMenuButton = document.querySelector(".menu-toggle");
const mainNav = document.querySelector(".main-nav");
const backendConfig = window.ONLINE_MECHANIC_SUPABASE_CONFIG;
let supabaseClient = null;
let backendSetupError = null;

try {
  if (backendConfig && backendConfig.url && backendConfig.anonKey && window.supabase) {
    supabaseClient = window.supabase.createClient(backendConfig.url, backendConfig.anonKey);
  }
} catch (error) {
  backendSetupError = error;
}

const prices = {
  car: { basic: "₹1,499", full: "₹3,499", repair: "From ₹499" },
  bike: { basic: "₹699", full: "₹1,499", repair: "From ₹299" },
};

const serviceNames = {
  basic: "Basic service",
  full: "Full service",
  repair: "Repair & inspection",
};

let selectedVehicle = "car";

if (supabaseClient) {
  bookingBackendNotice.hidden = true;
  bookingDisclaimer.textContent = "No payment now. Approved mechanics serving your PIN code can review this request.";
} else {
  bookingBackendNotice.textContent = backendSetupError
    ? `Supabase configuration is invalid: ${backendSetupError.message}`
    : "Online booking is not connected yet. Add your Supabase project URL and public anon key to supabase-config.js, then run supabase-schema.sql. Never use a service_role key in browser code.";
  bookingBackendNotice.hidden = false;
  bookingDisclaimer.textContent = "This request won't be sent until the shared booking backend is configured.";
}

function updateSummary() {
  const selectedService = form.querySelector('input[name="service"]:checked').value;
  summaryVehicle.textContent = selectedVehicle === "car" ? "Car" : "Bike";
  summaryService.textContent = serviceNames[selectedService];
  summaryPrice.textContent = prices[selectedVehicle][selectedService];

  document.querySelectorAll("[data-price]").forEach((priceElement) => {
    priceElement.textContent = prices[selectedVehicle][priceElement.dataset.price];
  });
}

vehicleOptions.forEach((option) => {
  option.addEventListener("click", () => {
    selectedVehicle = option.dataset.vehicle;
    vehicleOptions.forEach((item) => {
      const active = item === option;
      item.classList.toggle("is-active", active);
      item.setAttribute("aria-pressed", String(active));
    });
    updateSummary();
  });
});

serviceOptions.forEach((option) => {
  option.addEventListener("change", (event) => {
    if (event.target.matches('input[name="service"]')) {
      serviceOptions.forEach((item) => {
        item.classList.toggle("is-selected", item.contains(event.target));
      });
      updateSummary();
    }
  });
});

function formatLocalDate(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

const today = new Date();
const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
dateInput.min = formatLocalDate(today);
dateInput.value = formatLocalDate(tomorrow);

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  bookingError.hidden = true;
  bookingSuccess.hidden = true;
  if (!form.reportValidity()) return;

  if (!supabaseClient) {
    bookingError.textContent =
      "Booking wasn't sent. Connect Supabase using supabase-config.js and apply supabase-schema.sql first.";
    bookingError.hidden = false;
    return;
  }

  const formData = new FormData(form);
  const selectedService = formData.get("service");
  const date = new Date(`${formData.get("date")}T12:00:00`).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  submitButton.disabled = true;

  try {
    const { error } = await supabaseClient.from("service_requests").insert({
      customer_name: formData.get("name"),
      customer_phone: formData.get("phone"),
      vehicle_type: selectedVehicle,
      vehicle_model: formData.get("vehicleModel"),
      service_type: selectedService,
      address: formData.get("address"),
      postal_code: formData.get("pincode"),
      scheduled_date: formData.get("date"),
      scheduled_time: formData.get("time"),
    });

    if (error) throw error;

    document.querySelector("#success-message").textContent =
      `${serviceNames[selectedService]} for your ${selectedVehicle} was sent for PIN code ${formData.get("pincode")} on ${date}, ${formData.get("time")}. Approved mechanics in that area can now review it.`;
    document.querySelector("#booking-reference").textContent = "Status: Awaiting mechanic acceptance";
    bookingSuccess.hidden = false;
    bookingSuccess.scrollIntoView({ behavior: "smooth", block: "nearest" });
    form.reset();
    dateInput.value = formatLocalDate(tomorrow);
    selectedVehicle = "car";
    vehicleOptions.forEach((option) => {
      const active = option.dataset.vehicle === selectedVehicle;
      option.classList.toggle("is-active", active);
      option.setAttribute("aria-pressed", String(active));
    });
    serviceOptions.forEach((option) => {
      option.classList.toggle("is-selected", option.querySelector('input[name="service"]').checked);
    });
    updateSummary();
  } catch (error) {
    bookingError.textContent = `Booking could not be sent: ${error.message || "Please try again."}`;
    bookingError.hidden = false;
  } finally {
    submitButton.disabled = false;
  }
});

mobileMenuButton.addEventListener("click", () => {
  const isOpen = mobileMenuButton.getAttribute("aria-expanded") === "true";
  mobileMenuButton.setAttribute("aria-expanded", String(!isOpen));
  mainNav.classList.toggle("is-open", !isOpen);
});

mainNav.querySelectorAll("a").forEach((link) => {
  link.addEventListener("click", () => {
    mainNav.classList.remove("is-open");
    mobileMenuButton.setAttribute("aria-expanded", "false");
  });
});

updateSummary();
