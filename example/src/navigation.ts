export type Route = 'home' | 'experiments' | 'settings' | 'cameraDemo';

export type Navigate = (route: Route) => void;
