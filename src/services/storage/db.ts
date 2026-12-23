import type {
  ActivityLog, AppSettings, CommandTemplate, ConversationMessage, DropdownItem, Gateway, GpsBrand, GpsDevice, GpsModel,
  SimJob, SmsEvent, SmsTransaction, User,
} from '../../types'
import { createRepo } from './repository'

// One typed repository per collection. Services import from here only.
export const db = {
  users: createRepo<User>('users'),
  brands: createRepo<GpsBrand>('gps_brands'),
  models: createRepo<GpsModel>('gps_models'),
  devices: createRepo<GpsDevice>('gps_devices'),
  templates: createRepo<CommandTemplate>('command_templates'),
  sms: createRepo<SmsTransaction>('sms_queue'),
  smsLogs: createRepo<SmsEvent>('sms_logs'),
  messages: createRepo<ConversationMessage>('conversations'),
  gateways: createRepo<Gateway>('gateway'),
  activity: createRepo<ActivityLog>('activity_logs'),
  settings: createRepo<AppSettings>('app_settings'),
  simJobs: createRepo<SimJob>('sim_jobs'),
  dropdowns: createRepo<DropdownItem>('dropdown_items'),
}
