# Screen reader review

Automated checks (axe, in every e2e run) catch only part of the accessibility problems. This is a short manual pass with a real screen reader. It takes about 15 minutes; repeat it after large UI changes.

## Setup

- [NVDA](https://www.nvaccess.org/download/) on Windows (free), with Chrome or Firefox, on https://inti.jaimesarmiento.dev.
- Mouse aside: use only the keyboard. Useful keys: <kbd>Tab</kbd> / <kbd>Shift</kbd>+<kbd>Tab</kbd> between controls, <kbd>H</kbd> next heading, <kbd>D</kbd> next landmark, <kbd>Insert</kbd>+<kbd>F7</kbd> list of headings, links and landmarks, <kbd>Ctrl</kbd> to stop speech.
- Write down each problem with the screen, what you did, what NVDA said and what you expected.

## 1. Book as a customer (`/barberia-inti`)

- [ ] The page title and the main heading say where you are.
- [ ] Each service is read with its name, duration and price.
- [ ] Choosing a staff member and a day is clear; every time slot is read as a button with its time ("11:00 a. m.").
- [ ] Each form field is read with its label; a wrong phone number is announced as invalid, with its message.
- [ ] The reminders checkbox is read as unchecked, with its text.
- [ ] After confirming, the result ("¡Reserva confirmada!" or "¡Casi listo!") is reached and read.

## 2. Manage the booking (`/cita/…`, from "Gestionar mi cita")

- [ ] The booking details are read in order (service, staff member, date, time, price).
- [ ] "Cambiar fecha u hora" → picking a new time → "Confirmar cambio": the result "Listo: tu cita ahora es…" is announced without moving focus.
- [ ] "Cancelar cita" opens a dialog: focus goes to "No, mantenerla", <kbd>Tab</kbd> stays inside it and <kbd>Esc</kbd> closes it and returns focus to the button.
- [ ] The reminders switch is read as a switch with its state, and toggling it announces the result.

## 3. The business panel (`/panel`)

- [ ] Landmarks: navigation, main content and the demo notice are reachable with <kbd>D</kbd>; headings make sense with <kbd>H</kbd>.
- [ ] Agenda: a free range is read as "Nueva cita con Carlos, 10:00 a. m. a 2:00 p. m."; creating a booking from it with the keyboard announces "Cita creada para …" after the dialog closes.
- [ ] Opening a booking and marking "Adelanto recibido" or "Cancelar cita" announces the result.
- [ ] "Atender ahora": staff members who are busy are read as unavailable, with the reason.
- [ ] Services: the visibility switch announces whether the service is shown on the booking page.
- [ ] Team → "Guardar horario" announces "Horario de … guardado"; Settings → "Guardar cambios" announces "Cambios guardados".
- [ ] Recordatorios: each "Recordar" link says who and when; after opening one, "Recordado" is reached.

## 4. Mobile (optional)

- [ ] The same booking flow with TalkBack (Android) or VoiceOver (iPhone): swipe through the booking page and the "Más" menu.
