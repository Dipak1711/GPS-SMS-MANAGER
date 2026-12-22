// Pick-lists used by dropdowns across the app, so users choose instead of typing.
export const COUNTRIES = ['India', 'China', 'Taiwan', 'Hong Kong', 'Singapore', 'Japan', 'South Korea', 'United Arab Emirates', 'United Kingdom', 'Germany', 'Italy', 'United States', 'Other']
export const DESIGNATIONS = ['Operations Executive', 'Support Executive', 'Installation Technician', 'Field Engineer', 'Technical Support', 'Team Lead', 'Operations Manager', 'Fleet Coordinator', 'Customer Care', 'Trainee']
export const RESPONSE_FORMATS = [
  'Plain text acknowledgement (e.g. "OK" or "ERROR")',
  'Key:value pairs (e.g. PIP:host;PPT:port)',
  'Status report (multi-line text)',
  'Numeric status code',
  'Acknowledgement with device ID',
]
export const TIMEOUT_CHOICES: [number, string][] = [[30, '30 seconds'], [60, '1 minute'], [90, '90 seconds'], [120, '2 minutes'], [180, '3 minutes'], [300, '5 minutes'], [600, '10 minutes'], [900, '15 minutes']]
export const ONLINE_WINDOW_CHOICES: [number, string][] = [[1, '1 hour'], [6, '6 hours'], [12, '12 hours'], [24, '24 hours (1 day)'], [48, '2 days'], [72, '3 days'], [168, '7 days']]
export const RETRY_CHOICES: [number, string][] = [[0, 'No retries'], [1, '1 retry'], [2, '2 retries'], [3, '3 retries'], [4, '4 retries'], [5, '5 retries'], [10, '10 retries']]
