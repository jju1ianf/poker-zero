export function reportStorageError(
  message = 'Could not save on this device. Free up storage and retry before closing the app.',
) {
  window.dispatchEvent(new CustomEvent('poker-storage-error', { detail: message }));
}
