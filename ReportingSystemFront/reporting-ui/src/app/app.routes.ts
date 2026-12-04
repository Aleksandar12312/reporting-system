import { Routes } from '@angular/router';
import { HelpPage } from './pages/help-page';
import { ModelsPage } from './pages/models-page';
import { ScoresPage } from './pages/scores-page';
import { TopByFaultPage } from './pages/top-by-fault-page';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'units' },
  { path: 'units', component: ScoresPage, title: 'Unit faults' },
  // Lazy: the unit page carries the chart library (ECharts), so the other pages stay small.
  {
    path: 'units/:id',
    loadComponent: () => import('./pages/unit-detail-page').then((m) => m.UnitDetailPage),
    title: 'Unit',
  },
  { path: 'top-by-fault', component: TopByFaultPage, title: 'By fault kind' },
  { path: 'models', component: ModelsPage, title: 'Models' },
  { path: 'help', component: HelpPage, title: 'Help' },
  { path: '**', redirectTo: 'units' },
];
