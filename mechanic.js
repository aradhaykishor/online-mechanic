const demoJobs = [
  {
    id: "SP-2401",
    vehicle: "Honda City · 2022",
    vehicleType: "car",
    service: "Full service",
    customer: "A. Mehta",
    location: "Indiranagar",
    distance: "2.4 km away",
    time: "10:00 AM",
    price: 3499,
    status: "available",
  },
  {
    id: "SP-2402",
    vehicle: "Royal Enfield Classic · 2021",
    vehicleType: "bike",
    service: "Basic service",
    customer: "S. Rao",
    location: "Domlur",
    distance: "3.1 km away",
    time: "11:30 AM",
    price: 699,
    status: "available",
  },
  {
    id: "SP-2403",
    vehicle: "Maruti Swift · 2019",
    vehicleType: "car",
    service: "Repair & inspection",
    customer: "N. Shah",
    location: "Koramangala",
    distance: "4.6 km away",
    time: "2:00 PM",
    price: 499,
    status: "accepted",
  },
  {
    id: "SP-2398",
    vehicle: "Hyundai i20 · 2020",
    vehicleType: "car",
    service: "Basic service",
    customer: "P. Nair",
    location: "HSR Layout",
    distance: "3.8 km away",
    time: "8:30 AM",
    price: 1499,
    status: "completed",
  },
];

const serviceNames = {
  basic: "Basic service",
  full: "Full service",
  repair: "Repair & inspection",
};

const servicePrices = {
  car: { basic: 1499, full: 3499, repair: 499 },
  bike: { basic: 699, full: 1499, repair: 299 },
};

const numberFormat = new Intl.NumberFormat("en-IN");
const jobList = document.querySelector("#job-list");
const jobTabs = document.querySelectorAll(".job-tab");
const availabilityToggle = document.querySelector("#availability-toggle");
const availabilityLabel = document.querySelector("#availability-label");
const availabilityHint = document.querySelector("#availability-hint");
const portalToast = document.querySelector("#portal-toast");
const activeMetric = document.querySelector("#metric-active");
const completedMetric = document.querySelector("#metric-completed");
const earningsMetric = document.querySelector("#metric-earnings");
const setupNotice = document.querySelector("#backend-setup");
const authPanel = document.querySelector("#mechanic-auth");
const authMessage = document.querySelector("#auth-message");
const loginForm = document.querySelector("#mechanic-login-form");
const registerForm = document.querySelector("#mechanic-register-form");
const loginFields = document.querySelector("#mechanic-login-fields");
const registerFields = document.querySelector("#mechanic-register-fields");
const pendingPanel = document.querySelector("#mechanic-pending");
const mechanicDashboard = document.querySelector("#mechanic-dashboard");
const signOutButton = document.querySelector("#mechanic-signout");
const demoNotice = document.querySelector("#demo-notice");
const backendConfig = window.ONLINE_MECHANIC_SUPABASE_CONFIG;

let supabaseClient = null;
let clientError = null;
let currentUser = null;
let currentProfile = null;
let refreshTimer = null;
let activeFilter = "available";
let isAvailable = true;
let isLiveMode = false;
let jobs = demoJobs.map((job) => ({ ...job }));
let completedThisWeek = 12;
let weeklyEarnings = 18650;
let toastTimeout;

try {
  if (backendConfig && backendConfig.url && backendConfig.anonKey && window.supabase) {
    supabaseClient = window.supabase.createClient(backendConfig.url, backendConfig.anonKey);
  }
} catch (error) {
  clientError = error;
}

function getJobsCount(status) {
  return jobs.filter((job) => job.status === status).length;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

function renderRoutePreview() {
  const routeJobs = jobs
    .filter((job) => job.status === "accepted" || job.status === "available")
    .sort((left, right) => {
      if (left.status !== right.status) return left.status === "accepted" ? -1 : 1;
      return left.time.localeCompare(right.time);
    })
    .slice(0, 3);

  const timeline = document.querySelector("#route-timeline");
  if (routeJobs.length === 0) {
    timeline.innerHTML = '<p class="empty-jobs">No jobs on your schedule yet.</p>';
    return;
  }

  timeline.innerHTML = routeJobs.map((job, index) => `
    <div class="route-item ${index === 0 ? "is-next" : ""}">
      <span class="route-dot"></span>
      <div>
        <strong>${escapeHtml(job.time)} · ${escapeHtml(job.service)}</strong>
        <small>${escapeHtml(job.vehicle)} · ${escapeHtml(job.location)}</small>
      </div>
    </div>`).join("");
}

function updateDashboardCounts() {
  const availableCount = getJobsCount("available");
  const activeCount = getJobsCount("accepted");

  document.querySelector("#new-request-count").textContent =
    `${availableCount} new request${availableCount === 1 ? "" : "s"} waiting`;
  document.querySelector("#tab-available-count").textContent = availableCount;
  document.querySelector("#tab-active-count").textContent = activeCount;
  document.querySelector("#sidebar-available-count").textContent = availableCount;
  document.querySelector("#sidebar-active-count").textContent = activeCount;
  document.querySelector("#route-count").textContent =
    `${activeCount} ${activeCount === 1 ? "job" : "jobs"} accepted`;
  document.querySelector("#route-nearby-count").textContent =
    `${availableCount} request${availableCount === 1 ? "" : "s"} nearby`;
  activeMetric.textContent = activeCount;
  completedMetric.textContent = completedThisWeek;
  earningsMetric.textContent = `₹${numberFormat.format(weeklyEarnings)}`;

  renderRoutePreview();
}

function renderJobs() {
  const statusFilter = activeFilter === "active" ? "accepted" : activeFilter;
  const filteredJobs = jobs.filter((job) => job.status === statusFilter);
  if (filteredJobs.length === 0) {
    const emptyMessage = activeFilter === "available"
      ? "No new requests match your service PIN codes right now."
      : activeFilter === "active"
        ? "You don't have any active jobs at the moment."
        : "Completed jobs will show up here.";
    jobList.innerHTML = `<p class="empty-jobs">${emptyMessage}</p>`;
    return;
  }

  jobList.innerHTML = filteredJobs.map((job) => {
    const isAccepted = job.status === "accepted";
    const isCompleted = job.status === "completed";
    const statusLabel = isCompleted ? "Completed" : isAccepted ? "Accepted" : "New request";
    const statusClass = isCompleted ? "is-completed" : isAccepted ? "is-accepted" : "";
    const customerLine = job.customer
      ? `${escapeHtml(job.customer)} · ${escapeHtml(job.location)}`
      : `${escapeHtml(job.location)} · PIN ${escapeHtml(job.postalCode)}`;
    const contactLink = isAccepted && job.phone
      ? `<a class="job-contact" href="tel:${escapeHtml(job.phone)}">Call customer</a>`
      : "";
    const action = isCompleted
      ? '<span class="job-id">Service marked complete</span>'
      : isAccepted
        ? '<button class="job-action is-primary" type="button" data-job-action="complete">Mark complete</button>'
        : `<button class="job-action is-primary" type="button" data-job-action="accept"${isAvailable ? "" : " disabled"}>${isAvailable ? "Accept request" : "Set available to accept"}</button>`;

    return `
      <article class="job-card" data-job-id="${escapeHtml(job.id)}">
        <div class="job-card-top">
          <div class="job-vehicle">
            <span class="job-vehicle-icon" aria-hidden="true">${job.vehicleType === "bike" ? "◉" : "▰"}</span>
            <div><h3>${escapeHtml(job.vehicle)}</h3><p>${customerLine}</p></div>
          </div>
          <span class="job-status ${statusClass}">${statusLabel}</span>
        </div>
        <div class="job-service"><strong>${escapeHtml(job.service)}</strong><span>₹${numberFormat.format(job.price)}</span></div>
        <div class="job-details">
          <span><span aria-hidden="true">◷</span> ${escapeHtml(job.time)}</span>
          <span><span aria-hidden="true">⌖</span> ${escapeHtml(job.distance)}</span>
        </div>
        <div class="job-action-row"><span class="job-id">${isLiveMode ? "Request" : "Demo job"} · ${escapeHtml(job.id)}</span>${contactLink}${action}</div>
      </article>`;
  }).join("");
}

function selectFilter(filter) {
  activeFilter = filter;
  jobTabs.forEach((tab) => {
    const selected = tab.dataset.jobFilter === filter;
    tab.classList.toggle("is-active", selected);
    tab.setAttribute("aria-selected", String(selected));
  });
  renderJobs();
}

function showToast(message) {
  portalToast.textContent = message;
  portalToast.hidden = false;
  window.clearTimeout(toastTimeout);
  toastTimeout = window.setTimeout(() => {
    portalToast.hidden = true;
  }, 4200);
}

function showAuthMessage(message, isError) {
  authMessage.textContent = message;
  authMessage.classList.toggle("is-error", Boolean(isError));
  authMessage.hidden = false;
}

function setAvailabilityDisplay(available) {
  availabilityToggle.setAttribute("aria-pressed", String(available));
  availabilityToggle.setAttribute("aria-label", available ? "Pause availability" : "Resume availability");
  availabilityLabel.textContent = available ? "Available for jobs" : "Paused for new jobs";
  availabilityHint.textContent = available ? "Toggle to pause new requests" : "Toggle to resume new requests";
}

function setHeaderProfile(profile) {
  const name = profile.full_name || "Mechanic";
  document.querySelector("#profile-name").textContent = name;
  document.querySelector("#profile-initials").textContent = name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");
}

function setLiveDashboard(profile) {
  isLiveMode = true;
  isAvailable = profile.is_available;
  setupNotice.hidden = true;
  authPanel.hidden = true;
  pendingPanel.hidden = true;
  mechanicDashboard.hidden = false;
  demoNotice.hidden = true;
  signOutButton.hidden = false;
  document.querySelector("#portal-mode-badge").textContent = "LIVE";
  document.querySelector("#portal-footer-label").textContent = "Online Mechanic · Connected workspace";
  document.querySelector("#dashboard-subtitle").textContent =
    `Serving PIN codes ${profile.service_postcodes.join(", ")} · matching requests only`;
  document.querySelector("#route-footnote").textContent = "Open requests refresh automatically every 15 seconds.";
  document.querySelector("#completed-caption").textContent = "Completed requests this week";
  document.querySelector("#earnings-caption").textContent = "Estimated service value · before deductions";
  document.querySelector(".portal-welcome h1").innerHTML =
    `Welcome, ${escapeHtml(profile.full_name || "Mechanic")}<span class="brand-dot">.</span>`;
  setHeaderProfile(profile);
  setAvailabilityDisplay(isAvailable);
}

function showSignedOut() {
  window.clearInterval(refreshTimer);
  refreshTimer = null;
  isLiveMode = false;
  currentUser = null;
  currentProfile = null;
  jobs = [];
  signOutButton.hidden = true;
  pendingPanel.hidden = true;
  mechanicDashboard.hidden = true;
  authPanel.hidden = false;
  document.querySelector("#portal-mode-badge").textContent = "LIVE";
  document.querySelector("#profile-name").textContent = "Mechanic";
  document.querySelector("#profile-initials").textContent = "M";
  document.querySelector("#portal-mode-badge").textContent = "LIVE";
}

function priceFor(vehicleType, serviceType) {
  const vehiclePrices = servicePrices[vehicleType];
  return vehiclePrices ? vehiclePrices[serviceType] || 0 : 0;
}

function formatRequestTime(dateValue, timeValue) {
  const date = new Date(`${dateValue}T00:00:00`);
  const dateText = date.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  return `${dateText} · ${timeValue}`;
}

function mapRequest(request, status) {
  return {
    id: request.id,
    vehicle: request.vehicle_model,
    vehicleType: request.vehicle_type,
    service: serviceNames[request.service_type] || "Service request",
    customer: request.customer_name || "",
    phone: request.customer_phone || "",
    location: request.address || `PIN ${request.postal_code}`,
    postalCode: request.postal_code,
    distance: `PIN ${request.postal_code}`,
    time: formatRequestTime(request.scheduled_date, request.scheduled_time),
    price: priceFor(request.vehicle_type, request.service_type),
    status,
    completedAt: request.completed_at,
  };
}

function startJobRefresh() {
  window.clearInterval(refreshTimer);
  refreshTimer = window.setInterval(() => {
    if (document.visibilityState === "visible") void loadLiveJobs();
  }, 15000);
}

async function loadLiveJobs() {
  if (!isLiveMode || !currentUser) return;

  const { data: availableRequests, error: availableError } = await supabaseClient
    .from("available_service_requests")
    .select("id, vehicle_type, vehicle_model, service_type, postal_code, scheduled_date, scheduled_time, created_at")
    .order("scheduled_date", { ascending: true })
    .limit(50);
  if (availableError) {
    showToast(`Could not load matching requests: ${availableError.message}`);
    return;
  }

  const { data: assignedRequests, error: assignedError } = await supabaseClient
    .rpc("get_my_service_requests");
  if (assignedError) {
    showToast(`Could not load your accepted requests: ${assignedError.message}`);
    return;
  }

  const availableJobs = availableRequests.map((request) => mapRequest(request, "available"));
  const assignedJobs = assignedRequests.map((request) => mapRequest(request, request.status));
  jobs = [...availableJobs, ...assignedJobs];

  const weekStart = new Date();
  weekStart.setHours(0, 0, 0, 0);
  weekStart.setDate(weekStart.getDate() - ((weekStart.getDay() + 6) % 7));
  const completedThisWeekJobs = assignedJobs.filter((job) =>
    job.status === "completed" && job.completedAt && new Date(job.completedAt) >= weekStart);
  completedThisWeek = completedThisWeekJobs.length;
  weeklyEarnings = completedThisWeekJobs.reduce((total, job) => total + job.price, 0);

  updateDashboardCounts();
  renderJobs();
}

async function showMechanicForUser(user) {
  currentUser = user;
  const { data: profile, error } = await supabaseClient
    .from("mechanic_profiles")
    .select("id, full_name, phone, service_postcodes, approval_status, is_available")
    .eq("id", user.id)
    .maybeSingle();

  if (error) {
    showAuthMessage(`Could not load your mechanic profile: ${error.message}`, true);
    return;
  }
  if (!profile) {
    await supabaseClient.auth.signOut();
    showSignedOut();
    showAuthMessage("No mechanic registration was found for this account. Register as a mechanic first.", true);
    return;
  }

  currentProfile = profile;
  setHeaderProfile(profile);
  signOutButton.hidden = false;

  if (profile.approval_status !== "approved") {
    isLiveMode = false;
    mechanicDashboard.hidden = true;
    authPanel.hidden = true;
    pendingPanel.hidden = false;
    document.querySelector("#pending-title").textContent =
      profile.approval_status === "rejected" ? "Application needs attention" : "Application under review";
    document.querySelector("#pending-message").textContent =
      profile.approval_status === "rejected"
        ? "This mechanic profile is not active. Contact support if you think this is a mistake."
        : `Your account covers PIN codes ${profile.service_postcodes.join(", ")}. It must be approved before you can accept requests.`;
    return;
  }

  setLiveDashboard(profile);
  await loadLiveJobs();
  startJobRefresh();
}

async function handleLogin(event) {
  event.preventDefault();
  if (!supabaseClient) {
    showAuthMessage("Connect Supabase before signing in.", true);
    return;
  }

  const submit = loginForm.querySelector('button[type="submit"]');
  submit.disabled = true;
  try {
    const formData = new FormData(loginForm);
    const { data, error } = await supabaseClient.auth.signInWithPassword({
      email: formData.get("email"),
      password: formData.get("password"),
    });
    if (error) throw error;
    await showMechanicForUser(data.user);
    loginForm.reset();
  } catch (error) {
    showAuthMessage(`Sign-in failed: ${error.message || "Please try again."}`, true);
  } finally {
    submit.disabled = false;
  }
}

function parseServicePostcodes(value) {
  return [...new Set(value.split(/[,;\s]+/).map((postcode) => postcode.trim()).filter(Boolean))];
}

async function handleRegistration(event) {
  event.preventDefault();
  if (!supabaseClient) {
    showAuthMessage("Connect Supabase before registering.", true);
    return;
  }

  const formData = new FormData(registerForm);
  const fullName = String(formData.get("name")).trim();
  const phone = String(formData.get("phone")).trim();
  const postcodes = parseServicePostcodes(formData.get("postcodes"));
  if (!fullName || !phone) {
    showAuthMessage("Enter your name and mobile number.", true);
    return;
  }
  if (postcodes.length === 0 || postcodes.some((postcode) => !/^\d{6}$/.test(postcode))) {
    showAuthMessage("Enter one or more valid six-digit service PIN codes.", true);
    return;
  }

  const submit = registerForm.querySelector('button[type="submit"]');
  submit.disabled = true;
  try {
    const { data, error } = await supabaseClient.auth.signUp({
      email: formData.get("email"),
      password: formData.get("password"),
      options: {
        data: {
          role: "mechanic",
          full_name: fullName,
          phone,
          service_postcodes: postcodes,
        },
      },
    });
    if (error) throw error;

    registerForm.reset();
    if (data.session && data.user) {
      await showMechanicForUser(data.user);
    } else {
      showAuthMessage("Registration received. Check your email to confirm the account, then sign in. Admin approval is required before accepting jobs.", false);
    }
  } catch (error) {
    showAuthMessage(`Registration failed: ${error.message || "Please try again."}`, true);
  } finally {
    submit.disabled = false;
  }
}

async function toggleAvailability() {
  const nextAvailability = !isAvailable;
  availabilityToggle.disabled = true;

  if (isLiveMode && currentUser) {
    try {
      const { error } = await supabaseClient
        .from("mechanic_profiles")
        .update({ is_available: nextAvailability })
        .eq("id", currentUser.id);
      if (error) throw error;
      isAvailable = nextAvailability;
      setAvailabilityDisplay(isAvailable);
      await loadLiveJobs();
      showToast(isAvailable ? "You can receive matching requests now." : "New requests are paused.");
    } catch (error) {
      showToast(`Availability could not be updated: ${error.message || "Please try again."}`);
    } finally {
      availabilityToggle.disabled = false;
    }
    return;
  }

  isAvailable = nextAvailability;
  setAvailabilityDisplay(isAvailable);
  renderJobs();
  showToast(isAvailable ? "You're available for new demo requests." : "New demo requests are paused.");
  availabilityToggle.disabled = false;
}

async function updateJobStatus(job, action) {
  if (!isLiveMode) {
    if (action === "accept" && isAvailable && job.status === "available") {
      job.status = "accepted";
      showToast(`Demo job ${job.id} accepted. No customer has been notified.`);
    } else if (action === "complete" && job.status === "accepted") {
      job.status = "completed";
      completedThisWeek += 1;
      weeklyEarnings += job.price;
      showToast(`Demo job ${job.id} marked complete. Dashboard totals updated.`);
    }
    updateDashboardCounts();
    renderJobs();
    return;
  }

  try {
    const update = action === "accept"
      ? { status: "accepted", assigned_mechanic: currentUser.id }
      : { status: "completed", completed_at: new Date().toISOString() };
    const expectedStatus = action === "accept" ? "pending" : "accepted";
    const { data, error } = await supabaseClient
      .from("service_requests")
      .update(update)
      .eq("id", job.id)
      .eq("status", expectedStatus)
      .select("id")
      .maybeSingle();

    if (error) throw error;
    if (!data) {
      showToast("This request has changed or another mechanic already accepted it. Refreshing jobs.");
      await loadLiveJobs();
      return;
    }

    showToast(action === "accept" ? "Request accepted. Customer details are now available." : "Request marked complete.");
    await loadLiveJobs();
  } catch (error) {
    showToast(`Request could not be updated: ${error.message || "Please try again."}`);
  }
}

jobTabs.forEach((tab) => {
  tab.addEventListener("click", () => selectFilter(tab.dataset.jobFilter));
});

document.querySelectorAll("[data-filter-link]").forEach((link) => {
  link.addEventListener("click", () => selectFilter(link.dataset.filterLink));
});

availabilityToggle.addEventListener("click", () => {
  void toggleAvailability();
});

jobList.addEventListener("click", (event) => {
  const button = event.target.closest("[data-job-action]");
  if (!button) return;

  const card = button.closest("[data-job-id]");
  const job = jobs.find((item) => item.id === card.dataset.jobId);
  if (!job) return;

  button.disabled = true;
  void updateJobStatus(job, button.dataset.jobAction).finally(() => {
    if (button.isConnected) button.disabled = false;
  });
});

loginForm.addEventListener("submit", (event) => {
  void handleLogin(event);
});

registerForm.addEventListener("submit", (event) => {
  void handleRegistration(event);
});

signOutButton.addEventListener("click", async () => {
  if (supabaseClient) {
    const { error } = await supabaseClient.auth.signOut();
    if (error) {
      showToast(`Sign-out failed: ${error.message}`);
      return;
    }
  }
  showSignedOut();
  showAuthMessage("You have signed out.", false);
});

document.querySelector("#today-chip").textContent = new Intl.DateTimeFormat("en-IN", {
  weekday: "short",
  day: "numeric",
  month: "short",
}).format(new Date()).toUpperCase();

async function initializeMechanicHub() {
  if (!supabaseClient) {
    setupNotice.hidden = false;
    const configIsPresent = backendConfig && backendConfig.url && backendConfig.anonKey;
    setupNotice.querySelector("p").textContent = clientError
      ? `Supabase configuration is invalid: ${clientError.message}`
      : configIsPresent && !window.supabase
        ? "The Supabase client library did not load. Check your connection and reload the page."
        : "Set your Supabase project URL and public anon key in supabase-config.js, then run supabase-schema.sql to enable registration and shared jobs. Never use a service_role key in browser code.";
    authPanel.hidden = false;
    authMessage.textContent = "Registration and sign-in are disabled until Supabase is configured. The dashboard below uses sample jobs only.";
    authMessage.hidden = false;
    loginFields.disabled = true;
    registerFields.disabled = true;
    updateDashboardCounts();
    renderJobs();
    return;
  }

  loginFields.disabled = false;
  registerFields.disabled = false;
  mechanicDashboard.hidden = true;
  authPanel.hidden = false;
  try {
    const { data, error } = await supabaseClient.auth.getSession();
    if (error) throw error;
    if (data.session) {
      await showMechanicForUser(data.session.user);
    }
  } catch (error) {
    showAuthMessage(`Could not connect to your account: ${error.message || "Please reload and try again."}`, true);
  }
}

document.querySelectorAll("[data-job-filter]").forEach((tab) => {
  tab.addEventListener("click", () => {
    if (isLiveMode) void loadLiveJobs();
  });
});

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && isLiveMode) void loadLiveJobs();
});

initializeMechanicHub();
