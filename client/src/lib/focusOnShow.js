// ref={focusOnShow} moves the focus to an element when it appears, so a screen reader reads
// out what replaced the form. The element needs tabIndex={-1}.
export const focusOnShow = (element) => element?.focus();
