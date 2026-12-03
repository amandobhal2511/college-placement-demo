const revealItems = document.querySelectorAll(".reveal-item");

const observer = new IntersectionObserver(
    (entries, observer) => {

        entries.forEach((entry) => {

            if (!entry.isIntersecting) {
                return;
            }

            entry.target.classList.add("is-visible");

            observer.unobserve(entry.target);
        });

    },
    {
        threshold: 0.15
    }
);

revealItems.forEach((item) => {
    observer.observe(item);
});