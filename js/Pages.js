// Sidebar functionality
const menuBtn = document.getElementById("menuBtn");
const menuBtn2 = document.getElementById("menuBtn2");
const sidebar = document.getElementById("sidebar");
const content = document.getElementById("main");
const header = document.getElementById("mainHeader");
const overlay = document.getElementById("overlay");

const breakpoint = 768;

function handleScreenSize() {

    if (window.innerWidth <= breakpoint) {

        // Small screen: hide sidebar by default
        sidebar.classList.remove("hidden");
        sidebar.classList.remove("show");

        content.classList.add("full");
        header.classList.add("full");

        overlay.classList.remove("show");

        menuBtn2.classList.add("show");

    } else {

        // Large screen: show sidebar by default
        sidebar.classList.remove("hidden");
        sidebar.classList.remove("show");

        content.classList.remove("full");
        header.classList.remove("full");

        overlay.classList.remove("show");

        menuBtn2.classList.remove("show");
    }
}

function toggleSidebar() {

    if (window.innerWidth <= breakpoint) {

        // Mobile / Tablet
        sidebar.classList.toggle("show");
        overlay.classList.toggle("show");

    } else {

        // Desktop
        sidebar.classList.toggle("hidden");

        content.classList.toggle("full");
        header.classList.toggle("full");

        menuBtn2.classList.toggle("show");
    }
}

// Event listeners
menuBtn.addEventListener("click", toggleSidebar);
menuBtn2.addEventListener("click", toggleSidebar);

// Close sidebar when clicking overlay
overlay.addEventListener("click", () => {
    sidebar.classList.remove("show");
    overlay.classList.remove("show");
});

// Handle initial load and resizing
window.addEventListener("load", handleScreenSize);
window.addEventListener("resize", handleScreenSize);

// Initialize immediately
handleScreenSize();

document.addEventListener("DOMContentLoaded", () => {
    const profileDropdownContainer = document.getElementById("profileDropdown");
    const profileToggleButton = profileDropdownContainer.querySelector(".profile-toggle");

    // Toggle dropdown open/closed when button is clicked
    profileToggleButton.addEventListener("click", (event) => {
        event.stopPropagation(); // Prevents click event from bubbling up to document
        const isActive = profileDropdownContainer.classList.toggle("active");

        // Update ARIA accessibility state
        profileToggleButton.setAttribute("aria-expanded", isActive);
    });

    // Close dropdown instantly if clicking anywhere outside the component
    document.addEventListener("click", (event) => {
        if (!profileDropdownContainer.contains(event.target)) {
            profileDropdownContainer.classList.remove("active");
            profileToggleButton.setAttribute("aria-expanded", "false");
        }
    });

    // Close menu when pressing the Escape key (Accessibility best practice)
    document.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && profileDropdownContainer.classList.contains("active")) {
            profileDropdownContainer.classList.remove("active");
            profileToggleButton.setAttribute("aria-expanded", "false");
            profileToggleButton.focus();
        }
    });



    const notifDropdownContainer = document.getElementById("notifDropdown");
    const notifToggleButton = notifDropdownContainer.querySelector(".notif-toggle");

    // Toggle dropdown open/closed when button is clicked
    notifToggleButton.addEventListener("click", (event) => {
        event.stopPropagation(); // Prevents click event from bubbling up to document
        const isActive = notifDropdownContainer.classList.toggle("active");

        // Update ARIA accessibility state
        notifToggleButton.setAttribute("aria-expanded", isActive);
    });

    // Close dropdown instantly if clicking anywhere outside the component
    document.addEventListener("click", (event) => {
        if (!notifDropdownContainer.contains(event.target)) {
            notifDropdownContainer.classList.remove("active");
            notifToggleButton.setAttribute("aria-expanded", "false");
        }
    });

    // Close menu when pressing the Escape key (Accessibility best practice)
    document.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && notifDropdownContainer.classList.contains("active")) {
            notifDropdownContainer.classList.remove("active");
            notifToggleButton.setAttribute("aria-expanded", "false");
            notifToggleButton.focus();
        }
    });
});