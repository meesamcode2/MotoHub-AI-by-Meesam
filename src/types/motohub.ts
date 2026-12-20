export type PageId =
  | 'dashboard'
  | 'motorcycles'
  | 'compare'
  | 'calculator'
  | 'assistant'
  | 'booking'
  | 'track'
  | 'knowledge'
  | 'management';

export type MotorcycleBrand = 'Honda' | 'Suzuki' | 'Yamaha';

export type MotorcycleCategory = 'Commuter' | 'Classic' | 'Touring' | 'Sport Street';

export type AvailabilityStatus = 'In Stock' | 'Limited Stock' | 'Pre-Order';

export interface Motorcycle {
  id: string;
  name: string;
  brand: MotorcycleBrand;
  category: MotorcycleCategory;
  engineCc: number;
  pricePkr: number;
  availability: AvailabilityStatus;
  stockCount: number;
  imageUrl: string;
  tagline: string;
  description: string;
  colors: string[];
  specs: {
    engineType: string;
    transmission: string;
    startingSystem: string;
    fuelAverageKmL: string;
    fuelTankLiters: number;
    dryWeightKg: number;
    frontBrake: string;
    rearBrake: string;
    wheelType: string;
    seatHeightMm: number;
  };
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'error';
  content: string;
  timestamp: number;
  languageHint?: 'en' | 'ur-rom';
}

export interface ChatSession {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: ChatMessage[];
}

export type DemoBookingStatus = 'Pending Approval' | 'Scheduled' | 'Completed' | 'Cancelled';

export interface DemoBookingRecord {
  bookingId: string;
  customerAlias: string;
  motorcycleName: string;
  brand: MotorcycleBrand;
  type: 'Test Ride (20 min)' | 'Purchase Booking';
  preferredDate: string;
  preferredTime: string;
  status: DemoBookingStatus;
  channel: 'Web Form' | 'Chat with Meesam';
}

export interface PolicyTopic {
  id: string;
  title: string;
  summary: string;
  sampleQuestion: string;
  expectedScope: string;
}

export interface HealthStatus {
  ok: boolean;
  service: string;
  n8nConfigured: boolean;
}

export type AdminDecisionAction = 'approve' | 'reject';

export interface AdminStatusResponse {
  configured: boolean;
  missingKeys: string[];
}

export interface AdminSessionResponse {
  authenticated: boolean;
  csrfToken?: string;
  expiresAt?: number;
}

export interface AdminBooking {
  bookingId: string;
  customerName: string;
  email: string;
  phone: string;
  motorcycle: string;
  bookingType: string;
  date: string;
  time: string;
  status: string;
  approvalStatus: string;
  createdAt: string;
  notes: string;
  calendarStatus: string;
  decisionEligible: boolean;
}

export interface AdminBookingsCounts {
  pending: number;
  awaitingConfirmation?: number;
  confirmed: number;
  rejected: number;
  other: number;
}

export interface AdminBookingsResponse {
  success: boolean;
  total: number;
  counts: AdminBookingsCounts;
  bookings: AdminBooking[];
}

export interface AdminDecisionResponse {
  success: boolean;
  bookingId: string;
  action: AdminDecisionAction;
  message: string;
  workflowStatus?: string;
}

