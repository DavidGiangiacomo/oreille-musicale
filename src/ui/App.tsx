import { createHashRouter, Navigate, RouterProvider } from 'react-router';
import { isNativeApp } from '../platform/native';
import { AppLifecycle } from './AppLifecycle';
import { UpdatePrompt } from './components/UpdatePrompt';
import { ReminderScheduler } from './ReminderScheduler';
import { RouteFocus } from './RouteFocus';
import { SyncManager } from './SyncManager';
import { CourseScreen } from './course/CourseScreen';
import { DailySessionScreen } from './daily/DailySessionScreen';
import { WelcomeScreen } from './onboarding/WelcomeScreen';
import { PlacementHub, PlacementScreen } from './placement/PlacementScreen';
import { PulseScreen } from './pulse/PulseScreen';
import { RhythmScreen } from './rhythm/RhythmScreen';
import { AboutScreen } from './screens/AboutScreen';
import { HomeScreen } from './screens/HomeScreen';
import { LandmarksScreen } from './screens/LandmarksScreen';
import { SeriesScreen } from './series/SeriesScreen';
import { SettingsProvider } from './settings/SettingsProvider';
import { StatsScreen } from './stats/StatsScreen';
import { StepScreen } from './step/StepScreen';
import { LatencyScreen } from './taps/LatencyScreen';

// Routage par « # » : GitHub Pages ne sait pas rediriger les routes vers index.html,
// et la même construction sert telle quelle dans l'application Android.
const router = createHashRouter([
  { path: '/', element: <HomeScreen /> },
  { path: '/bienvenue', element: <WelcomeScreen /> },
  { path: '/parcours', element: <CourseScreen /> },
  { path: '/seance', element: <DailySessionScreen /> },
  { path: '/etape/:stepId', element: <StepScreen /> },
  { path: '/serie', element: <SeriesScreen /> },
  { path: '/rythme', element: <RhythmScreen /> },
  { path: '/pulsation', element: <PulseScreen /> },
  { path: '/a-propos', element: <AboutScreen /> },
  { path: '/statistiques', element: <StatsScreen /> },
  { path: '/reperes', element: <LandmarksScreen /> },
  { path: '/positionnement', element: <PlacementHub /> },
  { path: '/positionnement/:trackId', element: <PlacementScreen /> },
  { path: '/latence', element: <LatencyScreen /> },
  { path: '*', element: <Navigate to="/" replace /> },
]);

// Le service worker ne sert qu'à la version web publiée ; les rappels, qu'à Android.
const native = isNativeApp();
const withServiceWorker = import.meta.env.PROD && !native;

export function App() {
  return (
    <SettingsProvider>
      <RouterProvider router={router} />
      <AppLifecycle router={router} />
      <RouteFocus router={router} />
      <SyncManager />
      {native && <ReminderScheduler />}
      {withServiceWorker && <UpdatePrompt />}
    </SettingsProvider>
  );
}
