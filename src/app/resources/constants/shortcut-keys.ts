// Inside these, keys belong to the control: typing a number into the latency field or
// arrowing through the device list must not press a footswitch.
export const FORM_CONTROL_SELECTOR =
  'input, select, textarea, [contenteditable]:not([contenteditable="false"])';
