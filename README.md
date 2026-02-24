# ASCENSÃO OS — UI/Arquitetura (PWA Offline-First, sem frameworks)

Este pacote entrega **apenas a interface** e a arquitetura de navegação/estado de UI.
Sem lógica de negócio (dietas/treinos/missões reais). Tudo é mock/placeholder.

## Rodar local (correto)
PWA precisa de HTTP/HTTPS. **Não use `file://`**.

Na pasta do projeto:
```bash
python -m http.server 5173
```
Abra:
- `http://localhost:5173`

## Deploy no GitHub Pages
1) Suba os arquivos no repo.  
2) Settings → Pages → Deploy from a branch → `main` → `/(root)`  
3) Abra o link.

## Navegação
Tabs fixos:
- HOJE, MISSÕES, TIMER, MAPA, RELATÓRIO, CONFIG

HUD no topo é clicável e abre overlay.

## Persistência (somente UI)
Persistido no `localStorage`:
- `currentTab`
- `theme`
- `soundUI`
- `lockUI.enabled`
- (opcional) last overlay

## Pontos de plug (lógica futura)
Em `app.js`, `CONTRACTS` define schemas por exemplo:
- AppState, DayLog, Mission, Workout, Meal.
