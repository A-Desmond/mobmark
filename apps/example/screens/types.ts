export type FixtureScreen =
  | 'home'
  | 'inspect'
  | 'modal'
  | 'sheet'
  | 'feed'
  | 'profile'
  | 'settings';
export type PreviewSetting = 'showDetails' | 'darkCard' | 'showBadge' | 'largeText';

export type TodoTag = 'work' | 'code' | 'personal';

export type Todo = {
  id: string;
  title: string;
  completed: boolean;
  detail?: string;
  tag?: TodoTag;
};
