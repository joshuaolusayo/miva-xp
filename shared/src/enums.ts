/**
 * Plain TS mirrors of the Prisma enums in backend/prisma/schema.prisma.
 * Frontends don't depend on @prisma/client, so these are duplicated here
 * deliberately — keep them in sync whenever the schema enums change.
 */

export const UserRole = {
  SUPER_ADMIN: 'SUPER_ADMIN',
  PLATFORM_ADMIN: 'PLATFORM_ADMIN',
  CENTRE_ADMIN: 'CENTRE_ADMIN',
} as const;
export type UserRole = (typeof UserRole)[keyof typeof UserRole];

export const UserStatus = {
  ACTIVE: 'ACTIVE',
  SUSPENDED: 'SUSPENDED',
  INACTIVE: 'INACTIVE',
} as const;
export type UserStatus = (typeof UserStatus)[keyof typeof UserStatus];

export const CentreStatus = {
  PENDING: 'PENDING',
  ACTIVE: 'ACTIVE',
  SUSPENDED: 'SUSPENDED',
  INACTIVE: 'INACTIVE',
} as const;
export type CentreStatus = (typeof CentreStatus)[keyof typeof CentreStatus];

export const DeviceStatus = {
  CONNECTING: 'CONNECTING',
  ONLINE: 'ONLINE',
  IN_EXAMINATION: 'IN_EXAMINATION',
  IDLE: 'IDLE',
  OFFLINE: 'OFFLINE',
  BLOCKED: 'BLOCKED',
} as const;
export type DeviceStatus = (typeof DeviceStatus)[keyof typeof DeviceStatus];

export const ExamStatus = {
  DRAFT: 'DRAFT',
  SCHEDULED: 'SCHEDULED',
  LIVE: 'LIVE',
  PAUSED: 'PAUSED',
  CLOSED: 'CLOSED',
  ARCHIVED: 'ARCHIVED',
} as const;
export type ExamStatus = (typeof ExamStatus)[keyof typeof ExamStatus];

export const ExamAvailabilityMode = {
  ALL_ACTIVE_CENTRES: 'ALL_ACTIVE_CENTRES',
  SELECTED_CENTRES: 'SELECTED_CENTRES',
} as const;
export type ExamAvailabilityMode = (typeof ExamAvailabilityMode)[keyof typeof ExamAvailabilityMode];

export const QuestionType = {
  SINGLE_CHOICE: 'SINGLE_CHOICE',
  MULTIPLE_CHOICE: 'MULTIPLE_CHOICE',
  TRUE_FALSE: 'TRUE_FALSE',
  SHORT_ANSWER: 'SHORT_ANSWER',
} as const;
export type QuestionType = (typeof QuestionType)[keyof typeof QuestionType];

export const StudentStatus = {
  ACTIVE: 'ACTIVE',
  SUSPENDED: 'SUSPENDED',
  INACTIVE: 'INACTIVE',
} as const;
export type StudentStatus = (typeof StudentStatus)[keyof typeof StudentStatus];

export const LocationType = {
  REMOTE: 'REMOTE',
  CBT_CENTRE: 'CBT_CENTRE',
} as const;
export type LocationType = (typeof LocationType)[keyof typeof LocationType];

export const ExamSessionStatus = {
  IN_PROGRESS: 'IN_PROGRESS',
  SUBMITTED: 'SUBMITTED',
  TIME_EXPIRED: 'TIME_EXPIRED',
  DISCONNECTED: 'DISCONNECTED',
  ABANDONED: 'ABANDONED',
  TERMINATED: 'TERMINATED',
} as const;
export type ExamSessionStatus = (typeof ExamSessionStatus)[keyof typeof ExamSessionStatus];

export const StudentCentreSelectionSource = {
  SELF_SELECTED: 'SELF_SELECTED',
  ADMIN_REASSIGNED: 'ADMIN_REASSIGNED',
} as const;
export type StudentCentreSelectionSource = (typeof StudentCentreSelectionSource)[keyof typeof StudentCentreSelectionSource];

export const OperationalAlertType = {
  CAPACITY_REACHED: 'CAPACITY_REACHED',
  LOW_AVAILABILITY: 'LOW_AVAILABILITY',
  MASS_DISCONNECTION: 'MASS_DISCONNECTION',
  UNEXPECTED_DEVICE_COUNT: 'UNEXPECTED_DEVICE_COUNT',
  EXAMINATION_INCIDENT: 'EXAMINATION_INCIDENT',
} as const;
export type OperationalAlertType = (typeof OperationalAlertType)[keyof typeof OperationalAlertType];

export const OperationalAlertSeverity = {
  INFO: 'INFO',
  WARNING: 'WARNING',
  CRITICAL: 'CRITICAL',
} as const;
export type OperationalAlertSeverity = (typeof OperationalAlertSeverity)[keyof typeof OperationalAlertSeverity];

export const ReportType = {
  EXAMINATION_SUMMARY: 'EXAMINATION_SUMMARY',
  CENTRE_ATTENDANCE: 'CENTRE_ATTENDANCE',
  CENTRE_UTILISATION: 'CENTRE_UTILISATION',
  UNIQUE_STUDENTS: 'UNIQUE_STUDENTS',
} as const;
export type ReportType = (typeof ReportType)[keyof typeof ReportType];

export const ExportFormat = {
  CSV: 'CSV',
  XLSX: 'XLSX',
} as const;
export type ExportFormat = (typeof ExportFormat)[keyof typeof ExportFormat];

export const ExportStatus = {
  QUEUED: 'QUEUED',
  PROCESSING: 'PROCESSING',
  READY: 'READY',
  FAILED: 'FAILED',
} as const;
export type ExportStatus = (typeof ExportStatus)[keyof typeof ExportStatus];

export const NotificationChannel = {
  IN_APP: 'IN_APP',
  EMAIL: 'EMAIL',
  SMS: 'SMS',
} as const;
export type NotificationChannel = (typeof NotificationChannel)[keyof typeof NotificationChannel];

export const NotificationStatus = {
  PENDING: 'PENDING',
  SENT: 'SENT',
  FAILED: 'FAILED',
} as const;
export type NotificationStatus = (typeof NotificationStatus)[keyof typeof NotificationStatus];

export const NotificationType = {
  CENTRE_ONLINE: 'CENTRE_ONLINE',
  CENTRE_OFFLINE: 'CENTRE_OFFLINE',
  CAPACITY_REACHED: 'CAPACITY_REACHED',
  DEVICE_AVAILABILITY: 'DEVICE_AVAILABILITY',
  DEVICE_COUNT: 'DEVICE_COUNT',
  DEVICE_DISCONNECTED: 'DEVICE_DISCONNECTED',
  MASS_DISCONNECTION: 'MASS_DISCONNECTION',
  EXAM_STARTED: 'EXAM_STARTED',
  EXAM_ENDED: 'EXAM_ENDED',
  EXAM_PAUSED: 'EXAM_PAUSED',
  STUDENT_STARTED: 'STUDENT_STARTED',
  STUDENT_SUBMITTED: 'STUDENT_SUBMITTED',
  INCIDENT: 'INCIDENT',
  SYSTEM: 'SYSTEM',
} as const;
export type NotificationType = (typeof NotificationType)[keyof typeof NotificationType];
