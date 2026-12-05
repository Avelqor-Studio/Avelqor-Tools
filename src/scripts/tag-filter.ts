// Blog tag filter: reveals the tag buttons and shows only the cards with the chosen tag on
// this page. "All" shows every card. Without this script all cards show and the buttons stay hidden.
for (const group of document.querySelectorAll<HTMLElement>("[data-tag-filter]")) {
  const buttons = [...group.querySelectorAll<HTMLButtonElement>("button[data-tag]")];
  const cards = [...document.querySelectorAll<HTMLElement>("article[data-tag]")];
  group.removeAttribute("data-pending");
  for (const button of buttons) {
    button.addEventListener("click", () => {
      const tag = button.dataset["tag"] ?? "";
      for (const other of buttons) other.setAttribute("aria-pressed", String(other === button));
      for (const card of cards) {
        const holder = card.parentElement?.tagName === "SECTION" ? card.parentElement : card;
        holder.hidden = tag !== "" && card.dataset["tag"] !== tag;
      }
    });
  }
}
