// A drag that starts or ends inside a dialog is not a backdrop click.
export function bindDialogDismiss(root = document) {
  for (const dialog of root.querySelectorAll('dialog')) {
    let downOutside = false;
    const outside = (event) => {
      if (event.target !== dialog) return false;
      const rect = dialog.getBoundingClientRect();
      return event.clientX < rect.left || event.clientX > rect.right ||
        event.clientY < rect.top || event.clientY > rect.bottom;
    };

    dialog.addEventListener('pointerdown', (event) => {
      downOutside = event.isPrimary && event.button === 0 && outside(event);
    });
    dialog.addEventListener('pointercancel', () => { downOutside = false; });
    dialog.addEventListener('close', () => { downOutside = false; });
    dialog.addEventListener('click', (event) => {
      const dismiss = downOutside && outside(event);
      downOutside = false;
      if (!dismiss || !dialog.open) return;
      event.preventDefault();
      event.stopPropagation();
      // Match Escape: cancel remains vetoable, and no confirmation action is selected.
      if (dialog.dispatchEvent(new Event('cancel', { cancelable: true }))) dialog.close('');
    });
  }
}
