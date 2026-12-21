(function () {
  const dropzone = document.querySelector('[data-cv-dropzone]');
  const input = document.querySelector('[data-cv-input]');
  const filename = document.querySelector('[data-cv-filename]');
  if (!dropzone || !input || !filename) {
    return;
  }

  function showFile(file) {
    filename.textContent = file ? file.name : 'Drop your PDF here or browse files';
    dropzone.classList.toggle('has-file', Boolean(file));
  }

  input.addEventListener('change', () => showFile(input.files[0]));
  ['dragenter', 'dragover'].forEach((eventName) => {
    dropzone.addEventListener(eventName, (event) => {
      event.preventDefault();
      dropzone.classList.add('is-dragging');
    });
  });
  ['dragleave', 'drop'].forEach((eventName) => {
    dropzone.addEventListener(eventName, (event) => {
      event.preventDefault();
      dropzone.classList.remove('is-dragging');
    });
  });
  dropzone.addEventListener('drop', (event) => {
    const file = event.dataTransfer.files[0];
    if (!file) {
      return;
    }
    const transfer = new DataTransfer();
    transfer.items.add(file);
    input.files = transfer.files;
    showFile(file);
  });
}());
