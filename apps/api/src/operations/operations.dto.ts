import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Length,
} from 'class-validator';
import { PageDto } from '../events/events.dto';
export class AdmissionSettingsDto {
  @IsISO8601() opensAt!: string;
  @IsISO8601() closesAt!: string;
  @IsBoolean() dynamicQrEnabled!: boolean;
  @IsBoolean() manualCodeAllowed!: boolean;
}
export class GateDto {
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(1, 80)
  name!: string;
  @IsBoolean() enabled!: boolean;
  @IsArray() @ArrayMaxSize(100) @ArrayUnique() @IsUUID('4', { each: true }) sectionIds!: string[];
}
export class GateAssignmentDto {
  @IsArray() @ArrayMaxSize(100) @ArrayUnique() @IsUUID('4', { each: true }) gateIds!: string[];
}
export class ReasonDto {
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(10, 1000)
  reason!: string;
}
export class ReissueDto {
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(10, 500)
  reason!: string;
}
export class TransferDto {
  @IsEmail() @Length(3, 254) email!: string;
}
export class GuestQueryDto extends PageDto {
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(2, 100)
  q?: string;
  @IsOptional() @IsIn(['VALID', 'USED', 'CANCELLED']) status?: 'VALID' | 'USED' | 'CANCELLED';
}
export class ManualAdmissionDto {
  @IsUUID('4') ticketId!: string;
  @IsOptional() @IsUUID('4') gateId?: string;
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(10, 500)
  reason!: string;
}
export class EventActionDto extends ReasonDto {
  @IsIn(['ANNOUNCE', 'POSTPONE', 'RESCHEDULE', 'CANCEL']) action!:
    'ANNOUNCE' | 'POSTPONE' | 'RESCHEDULE' | 'CANCEL';
  @IsOptional() @IsISO8601() startsAt?: string;
  @IsOptional() @IsISO8601() endsAt?: string;
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(1, 180)
  venueName?: string;
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(1, 500)
  venueAddress?: string;
}
export class RefundReviewDto {
  @IsIn(['APPROVE', 'REJECT', 'COMPLETE']) action!: 'APPROVE' | 'REJECT' | 'COMPLETE';
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(10, 1000)
  note!: string;
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(5, 150)
  paymentReference?: string;
}
export class RefundQueryDto extends PageDto {
  @IsOptional() @IsIn(['REQUESTED', 'APPROVED', 'REJECTED', 'COMPLETED']) status?:
    'REQUESTED' | 'APPROVED' | 'REJECTED' | 'COMPLETED';
  @IsOptional() @IsUUID('4') eventId?: string;
  @IsOptional() @IsUUID('4') orderId?: string;
}
export class ReportQueryDto {
  @IsOptional() @IsISO8601() from?: string;
  @IsOptional() @IsISO8601() to?: string;
}
export class MailQueryDto extends PageDto {
  @IsOptional() @IsIn(['PENDING', 'SENDING', 'SENT', 'FAILED']) status?:
    'PENDING' | 'SENDING' | 'SENT' | 'FAILED';
}
