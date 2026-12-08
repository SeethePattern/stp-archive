/* Local-only enquiry composer. Analytics contain only fixed category/action identifiers. */
(() => {
  'use strict';
  const dialog = document.getElementById('enquiryDialog');
  if (!dialog) return;
  const byId = id => document.getElementById(id);
  const service = byId('enquiryService');
  const duration = byId('enquiryDuration');
  const message = byId('enquiryMessage');
  const address = byId('enquiryAddress');
  const subject = byId('enquirySubject');
  const mail = byId('enquiryMail');
  const status = byId('enquiryStatus');
  const manual = byId('enquiryManual');
  const manualText = byId('enquiryManualText');
  const title = byId('enquiryTitle');
  const serviceLabel = byId('enquiryServiceLabel');
  const services = {
    consultation: { subject: 'Scientific consultation enquiry', hint: 'Describe your scientific idea, question or proposed mechanism and what you would like to discuss.' },
    manuscript: { subject: 'Manuscript assessment enquiry', hint: 'Describe your manuscript or theory, its approximate length and the feedback you are seeking.' },
    model: { subject: 'Cosmological model assessment enquiry', hint: 'Describe your cosmological model, available supporting material and what you would like the assessment to address.' },
    general: { subject: 'General correspondence', hint: 'What would you like to get in touch about?' },
    feedback: { subject: 'Scientific feedback / video suggestion', hint: 'Include the topic or video, your feedback or suggestion, and links to relevant original sources if available.' },
    commercial: { subject: 'Sponsorship / commercial enquiry', hint: 'Include your organisation, proposed opportunity, relevant links and any proposed dates or requirements.' },
    media: { subject: 'Media / collaboration enquiry', hint: 'Describe the proposed interview, event or collaboration, including dates, deadlines and time zones where relevant.' }
  };
  const groups = {
    consultancy: [ ['consultation', 'Scientific discussion and consultation'], ['manuscript', 'Independent manuscript assessment'], ['model', 'Cosmological model assessment'] ],
    contact: [ ['general', 'General correspondence'], ['feedback', 'Scientific feedback and video suggestions'], ['commercial', 'Sponsorship and commercial enquiries'], ['media', 'Media and collaboration enquiries'] ]
  };
  let mode = 'consultancy';
  // Keep unsent drafts in memory only, separated by service/category.
  const drafts = new Map();
  let current = service.value;
  function setMode(next) {
    mode = next;
    title.textContent = mode === 'contact' ? 'Contact See the Pattern' : 'Consultancy enquiry';
    serviceLabel.textContent = mode === 'contact' ? 'Enquiry type' : 'Service';
    service.replaceChildren(...groups[mode].map(([value, label]) => new Option(label, value)));
    // Dialogue email actions are counted separately from the direct Contact email link.
  }
  function choose(value) {
    drafts.set(current, message.value);
    const next = groups.contact.some(([key]) => key === value) ? 'contact' : 'consultancy';
    if (next !== mode) setMode(next);
    service.value = value;
    current = value;
    message.value = drafts.get(value) || '';
    manual.hidden = true;
    update();
  }
  function body() {
    const selected = duration.querySelector('input:checked');
    return (service.value === 'consultation' && selected ? 'Preferred session: ' + selected.value + '\n\n' : '') + message.value.trim();
  }
  function update() {
    const config = services[service.value];
    duration.hidden = service.value !== 'consultation';
    subject.value = config.subject;
    message.placeholder = config.hint;
    mail.href = 'mailto:' + address.value + '?subject=' + encodeURIComponent(subject.value) + '&body=' + encodeURIComponent(body());
    manualText.value = body();
    status.textContent = '';
  }
  function recordEnquiry(kind, group = mode, method = current, action = '') {
    if (!groups[group].some(([key]) => key === method)) return;
    const properties = {method};
    if (action) properties.location = action;
    if (typeof window.trackEvent === 'function') window.trackEvent(group + '_enquiry_' + kind, properties);
  }
  document.querySelectorAll('[data-enquiry-service]').forEach(button => {
    button.addEventListener('click', () => {
      choose(button.dataset.enquiryService);
      dialog.showModal();
      recordEnquiry('opened');
    });
  });
  byId('enquiryClose').addEventListener('click', () => dialog.close());
  service.addEventListener('change', () => {
    if (service.value === current) return;
    choose(service.value);
    recordEnquiry('opened');
  });
  mail.addEventListener('click', () => recordEnquiry('action', mode, current, 'open_email_client'));
  duration.addEventListener('change', update);
  message.addEventListener('input', update);
  function selectField(field) { field.focus(); field.select(); }
  async function copy(kind) {
    const groupAtClick = mode;
    const methodAtClick = current;
    const field = kind === 'address' ? address : kind === 'subject' ? subject : manualText;
    const value = kind === 'body' ? body() : field.value;
    const name = kind === 'address' ? 'Email address' : kind === 'subject' ? 'Subject' : 'Enquiry text';
    if (!value.trim()) { status.textContent = 'Please enter a brief description first.'; message.focus(); return; }
    try {
      if (!navigator.clipboard || !navigator.clipboard.writeText) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(value);
      status.textContent = name + ' copied.';
      if (kind === 'body') recordEnquiry('action', groupAtClick, methodAtClick, 'copy_body');
      return;
    } catch (_) {
      // A visible, selectable fallback also works if clipboard permission is denied.
      if (kind === 'body') { manualText.value = value; manual.hidden = false; }
      selectField(field);
      status.textContent = name + ' selected. Use Ctrl+C, Command+C or your device’s Copy command.';
    }
  }
  dialog.querySelectorAll('[data-enquiry-copy]').forEach(button => {
    button.addEventListener('click', () => copy(button.dataset.enquiryCopy));
  });
  update();
})();
