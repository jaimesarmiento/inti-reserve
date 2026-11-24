## Qué cambia

<!-- Resumen en 2–4 líneas: qué problema resuelve y cómo. -->

## Cómo se probó

<!-- Tests agregados o ejecutados, y qué se revisó a mano en el navegador. -->

## Capturas

<!-- Si cambia la UI: antes / después, en celular y escritorio. -->

## Checklist

- [ ] Los commits siguen Conventional Commits (`tipo(alcance): descripción`).
- [ ] `pnpm check` y `pnpm test:e2e` pasan en local.
- [ ] Si hay una pantalla nueva, está incluida en la revisión de axe de `e2e/panel.spec.ts`.
- [ ] Hay tests para la lógica nueva o el bug corregido.
- [ ] **Accesibilidad:** se puede usar solo con teclado, el foco es visible, los controles tienen nombre accesible y el contraste es suficiente en modo claro y oscuro.
- [ ] **HTML semántico:** encabezados en orden, `button` para acciones y `a` para navegación, formularios con `label`.
- [ ] Funciona en celular (375 px) y en escritorio.
- [ ] Sin datos personales reales en el código, los tests o las capturas.

## Pendiente o fuera de alcance

<!-- Lo que queda para otro PR. -->
