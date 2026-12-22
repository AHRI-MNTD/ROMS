import { z } from "zod";

// ─── Biospecimen ──────────────────────────────────────────────────────────────

export const SampleStatusSchema = z.enum([
  "REGISTERED",
  "IN_PROCESSING",
  "STORED",
  "DISPATCHED",
  "DEPLETED",
  "DESTROYED",
]);

export const CreateSampleSchema = z.object({
  accessionId: z.string().min(3).max(64),
  participantId: z.string().cuid(),
  collectedAt: z.coerce.date(),
  storageLocationId: z.string().cuid().optional(),
  status: SampleStatusSchema.default("REGISTERED"),
  studyCode: z.string().optional(),
  collectorId: z.string().optional(),
  notes: z.string().max(2000).optional(),
});

export type CreateSampleInput = z.infer<typeof CreateSampleSchema>;

export const UpdateSampleSchema = z
  .object({
    status: SampleStatusSchema.optional(),
    notes: z.string().max(2000).optional(),
    storageLocationId: z.string().cuid().nullable().optional(),
  })
  .strict();

export type UpdateSampleInput = z.infer<typeof UpdateSampleSchema>;

// ─── QMS / SOP ────────────────────────────────────────────────────────────────

export const SOPStatusSchema = z.enum(["DRAFT", "REVIEW", "APPROVED", "RETIRED"]);

export const CreateSOPSchema = z.object({
  code: z.string().min(2).max(32),
  title: z.string().min(3).max(255),
  version: z.string().default("1.0"),
  ownerId: z.string().cuid(),
  status: SOPStatusSchema.default("DRAFT"),
  description: z.string().max(5000).optional(),
});

export type CreateSOPInput = z.infer<typeof CreateSOPSchema>;

export const CreateCAPASchema = z.object({
  finding: z.string().min(10).max(2000),
  ownerId: z.string().cuid(),
  dueDate: z.coerce.date(),
  status: z.enum(["OPEN", "IN_PROGRESS", "CLOSED", "OVERDUE"]).default("OPEN"),
  sopId: z.string().cuid().optional(),
});

export type CreateCAPAInput = z.infer<typeof CreateCAPASchema>;

// ─── Finance / Grant ──────────────────────────────────────────────────────────

export const GrantStatusSchema = z.enum([
  "DRAFT",
  "SUBMITTED",
  "UNDER_REVIEW",
  "AWARDED",
  "ACTIVE",
  "CLOSED",
  "REJECTED",
]);

export const CreateGrantSchema = z.object({
  code: z.string().min(2).max(32),
  title: z.string().min(3).max(255),
  funder: z.string().min(2).max(255),
  awardedAmount: z.number().positive(),
  currency: z.string().length(3).default("USD"),
  startDate: z.coerce.date(),
  endDate: z.coerce.date(),
  status: GrantStatusSchema.default("DRAFT"),
});

export type CreateGrantInput = z.infer<typeof CreateGrantSchema>;

// ─── Participant ──────────────────────────────────────────────────────────────

export const ParticipantStatusSchema = z.enum([
  "SCREENED",
  "ENROLLED",
  "ACTIVE",
  "COMPLETED",
  "WITHDRAWN",
  "LOST_TO_FOLLOWUP",
]);

export const CreateParticipantSchema = z.object({
  pseudonymId: z.string().min(3).max(64),
  studyId: z.string().cuid(),
  status: ParticipantStatusSchema.default("SCREENED"),
  enrolledAt: z.coerce.date().optional(),
});

export type CreateParticipantInput = z.infer<typeof CreateParticipantSchema>;

export const CreateConsentSchema = z.object({
  participantId: z.string().cuid(),
  version: z.string().default("1.0"),
  signedAt: z.coerce.date(),
  witnessId: z.string().optional(),
});

export type CreateConsentInput = z.infer<typeof CreateConsentSchema>;

// ─── Regulatory ───────────────────────────────────────────────────────────────

export const EthicsStatusSchema = z.enum([
  "DRAFT",
  "SUBMITTED",
  "PENDING_REVIEW",
  "APPROVED",
  "CONDITIONALLY_APPROVED",
  "REJECTED",
  "EXPIRED",
]);

export const CreateEthicsSubmissionSchema = z.object({
  studyId: z.string().cuid(),
  committee: z.string().min(3).max(255),
  status: EthicsStatusSchema.default("DRAFT"),
  submittedAt: z.coerce.date().optional(),
});

export type CreateEthicsSubmissionInput = z.infer<typeof CreateEthicsSubmissionSchema>;

export const AdverseEventSeveritySchema = z.enum([
  "MILD",
  "MODERATE",
  "SEVERE",
  "LIFE_THREATENING",
  "FATAL",
]);

export const CreateAdverseEventSchema = z.object({
  studyId: z.string().cuid(),
  participantId: z.string().cuid(),
  severity: AdverseEventSeveritySchema,
  description: z.string().min(10).max(5000),
  reportedAt: z.coerce.date(),
  seriousness: z.enum(["SERIOUS", "NON_SERIOUS"]),
});

export type CreateAdverseEventInput = z.infer<typeof CreateAdverseEventSchema>;

// ─── Inventory ────────────────────────────────────────────────────────────────

export const CreateStockItemSchema = z.object({
  sku: z.string().min(2).max(64),
  name: z.string().min(2).max(255),
  lotNumber: z.string().max(64).optional(),
  expiryDate: z.coerce.date().optional(),
  dateReceived: z.coerce.date().optional(),
  quantity: z.number().int().nonnegative(),
  minThreshold: z.number().int().nonnegative().default(5),
  unit: z.string().max(32).default("units"),
});

export type CreateStockItemInput = z.infer<typeof CreateStockItemSchema>;

export const BulkCheckoutItemSchema = z.object({
  stockItemId: z.string().min(1),
  quantity: z.number().int().positive(),
  unit: z.string().max(64).optional().nullable(),
  projectFor: z.string().optional().nullable(),
  requestedBy: z.string().max(255).optional().nullable(),
  lotNumber: z.string().max(64).optional().nullable(),
  remark: z.string().max(1000).optional().nullable(),
});

export const BulkCheckoutSchema = z.object({
  items: z.array(BulkCheckoutItemSchema).nonempty(),
});

export type BulkCheckoutInput = z.infer<typeof BulkCheckoutSchema>;

export const BulkCheckInItemSchema = z.object({
  mode: z.enum(["existing", "new"]),
  stockItemId: z.string().optional().nullable(),
  sku: z.string().min(2).max(64).optional().nullable(),
  barcode: z.string().max(64).optional().nullable(),
  name: z.string().min(2).max(255).optional().nullable(),
  itemDescription: z.string().min(2).max(255).optional().nullable(),
  category: z.string().optional().nullable(),
  unit: z.string().optional().nullable(),
  unitDescription: z.string().optional().nullable(),
  quantity: z.number().int().positive(),
  minThreshold: z.number().int().nonnegative().optional().nullable(),
  projectFor: z.string().optional().nullable(),
  lotNumber: z.string().max(64).optional().nullable(),
  dateReceived: z.coerce.date().optional().nullable(),
  expiryDate: z.coerce.date().optional().nullable(),
  remark: z.string().max(1000).optional().nullable(),
  note: z.string().max(1000).optional().nullable(),
  unitPrice: z.number().nonnegative().optional().nullable(),
  currency: z.string().max(16).optional().nullable(),
  totalPrice: z.number().nonnegative().optional().nullable(),
  settleLoanId: z.string().optional().nullable(),
  settleLoanQuantity: z.number().int().positive().optional().nullable(),
});

export const BulkCheckInSchema = z.object({
  items: z.array(BulkCheckInItemSchema).nonempty(),
});

export type BulkCheckInInput = z.infer<typeof BulkCheckInSchema>;

export const CreateInventoryRequestItemSchema = z.object({
  id: z.string().min(1),
  quantity: z.number().int().positive(),
  unit: z.string().max(32).optional().nullable(),
  unitDescription: z.string().max(128).optional().nullable(),
  remark: z.string().max(500).optional().nullable(),
  lotNumber: z.string().max(64).optional().nullable(),
});

export const CreateInventoryRequestSchema = z.object({
  items: z.array(CreateInventoryRequestItemSchema).min(1),
  project: z.string().max(128).optional().nullable(),
  requestedFor: z.string().max(128).optional().nullable(),
  team: z.string().max(128).optional().nullable(),
  timestamp: z.coerce.date().optional().nullable(),
});

export type CreateInventoryRequestInput = z.infer<typeof CreateInventoryRequestSchema>;

export const ReagentStorageConditionSchema = z.enum(["80", "20", "2-8", "Ambient"]);
export const ReagentAssayTypeSchema = z.enum([
  "Sequencing primers", "Enzymes", "RNA extruction Magmax kit", "Genotyping Pf", "Mag Max", "qPCR",
  "Sequensing", "leshimaniasis", "G6PD Primer", "RFLP drug Resistance primers", "unknowns",
  "plasmid and probe", "Digital PCR", "Parasite PvPf Genotyping Primers", "Immunoassay",
  "Recieved from CDC", "nPCR", "Purification (DNA/RNA)", "RT-qPCR", "Primers",
  "Conventional PCR", "DNA ladder", "Mosquito Id",
]);

export const ReagentCheckInSchema = z.object({
  reagentCode: z.string().min(1).max(64),
  description: z.string().min(2).max(500),
  assayType: ReagentAssayTypeSchema,
  reagentType: z.string().max(128).optional().nullable(),
  concentration: z.string().max(128).optional().nullable(),
  concentrationValue: z.number().nonnegative(),
  concentrationUnit: z.string().max(32).optional().nullable(),
  quantity: z.number().nonnegative().optional().nullable(),
  quantityUnit: z.string().max(32).optional().nullable(),
  volume: z.number().nonnegative().optional().nullable(),
  volumeUnit: z.string().max(32).optional().nullable(),
  lotNumber: z.string().max(128).optional().nullable(),
  expiryDate: z.coerce.date().optional().nullable(),
  storageCondition: ReagentStorageConditionSchema,
  location: z.string().max(255).optional().nullable(),
  receivedFrom: z.string().max(255).optional().nullable(),
  minThreshold: z.number().nonnegative().default(0),
});

export const ReagentCheckoutSchema = z.object({
  reagentItemId: z.string().min(1),
  concentration: z.number().positive(),
  numberOfVill: z.number().int().positive().optional(),
  expectedReturn: z.number().nonnegative().optional(),
  projectFor: z.string().max(128).optional().nullable(),
  requestedFor: z.string().max(128).optional().nullable(),
  remark: z.string().max(500).optional().nullable(),
});

export const ReagentRequestSchema = z.object({
  reagentItemId: z.string().min(1).optional().nullable(),
  assayType: ReagentAssayTypeSchema,
  reagentType: z.string().max(128).optional().nullable(),
  projectFor: z.string().max(128),
  concentration: z.number().positive(),
  concentrationUnit: z.string().max(32).optional().nullable(),
  numberOfVill: z.number().int().positive().optional(),
  expectedReturn: z.number().nonnegative().optional(),
  requestedFor: z.string().max(128).optional().nullable(),
  additionalFields: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional(),
  remark: z.string().max(500).optional().nullable(),
});

export const ReagentDecisionSchema = z.object({
  items: z.array(z.object({
    requestId: z.string().min(1),
    status: z.enum(["APPROVED", "PARTIAL", "REJECTED"]),
    approvedConcentration: z.number().nonnegative().optional(),
    remark: z.string().max(500).optional().nullable(),
  })).min(1),
});

export const InventoryDecisionItemSchema = z.object({
  movementId: z.string().min(1),
  id: z.string().optional().nullable(), // Allow optional stock item id
  status: z.enum(["APPROVED", "REJECTED", "PARTIAL"]),
  acceptedQuantity: z.number().int().nonnegative().optional().nullable(),
  remark: z.string().max(500).optional().nullable(),
});

export const InventoryDecisionSchema = z.object({
  items: z.array(InventoryDecisionItemSchema).min(1),
  timestamp: z.coerce.date().optional().nullable(),
});

export type InventoryDecisionInput = z.infer<typeof InventoryDecisionSchema>;

export const CreateProjectLoanSchema = z.object({
  stockItemId: z.string().min(1, "Stock item is required"),
  borrowerProject: z.string().min(1, "Borrowing project is required"),
  lenderProject: z.string().min(1, "Lending project is required"),
  requestedQuantity: z.number().int().positive("Requested quantity must be positive"),
  dueDate: z.string().optional().nullable(),
  requestNotes: z.string().optional().nullable(),
});

export type CreateProjectLoanInput = z.infer<typeof CreateProjectLoanSchema>;

export const CreateProjectLoanBatchSchema = z.object({
  items: z.array(CreateProjectLoanSchema).min(1, "At least one loan item is required"),
});

export type CreateProjectLoanBatchInput = z.infer<typeof CreateProjectLoanBatchSchema>;

export const ProjectLoanDecisionSchema = z.object({
  status: z.enum(["APPROVED", "REJECTED"]),
  approvedQuantity: z.number().int().nonnegative().optional().nullable(),
  decisionNotes: z.string().optional().nullable(),
});

export type ProjectLoanDecisionInput = z.infer<typeof ProjectLoanDecisionSchema>;

export const ReturnProjectLoanSchema = z.object({
  returnedQuantity: z.number().int().positive().optional().nullable(),
  returnNotes: z.string().optional().nullable(),
});

export type ReturnProjectLoanInput = z.infer<typeof ReturnProjectLoanSchema>;

// ─── HR ───────────────────────────────────────────────────────────────────────

export const CreateStaffProfileSchema = z.object({
  userId: z.string().cuid(),
  department: z.string().min(2).max(128),
  jobTitle: z.string().min(2).max(128),
  startDate: z.coerce.date(),
  employmentType: z.string().max(64).optional(),
  contractEndDate: z.coerce.date().optional().nullable(),
  contractRenewalDate: z.coerce.date().optional().nullable(),
  phone: z.string().max(32).optional().nullable(),
  emergencyContact: z.string().max(128).optional().nullable(),
  sex: z.string().optional().nullable(),
  personalEmail: z.string().optional().nullable(),
  ahriEmail: z.string().optional().nullable(),
  mntdProject: z.string().optional().nullable(),
  mntdTeams: z.array(z.string()).optional().default([]),
  mntdProjectsInvolved: z.array(z.string()).optional().default([]),
  firstDegree: z.string().optional().nullable(),
  firstDegreeUniv: z.string().optional().nullable(),
  firstDegreeUnivOther: z.string().optional().nullable(),
  firstDegreeYear: z.string().optional().nullable(),
  secondDegree: z.string().optional().nullable(),
  secondDegreeUniv: z.string().optional().nullable(),
  secondDegreeUnivOther: z.string().optional().nullable(),
  secondDegreeYear: z.string().optional().nullable(),
  thirdDegree: z.string().optional().nullable(),
  thirdDegreeUnivCountry: z.string().optional().nullable(),
  thirdDegreeYear: z.string().optional().nullable(),
  currentlyStudying: z.boolean().optional().nullable(),
  studyMastersField: z.string().optional().nullable(),
  studyMastersUniv: z.string().optional().nullable(),
  studyMastersYear: z.string().optional().nullable(),
  studyPhdField: z.string().optional().nullable(),
  studyPhdUniv: z.string().optional().nullable(),
  studyPhdYear: z.string().optional().nullable(),
  studyCertField: z.string().optional().nullable(),
  studyCertUniv: z.string().optional().nullable(),
  studyCertYear: z.string().optional().nullable(),
  totalWorkExp: z.string().optional().nullable(),
  totalWorkExpAhri: z.string().optional().nullable(),
  propertyInventory: z.any().optional().nullable(),
});

export type CreateStaffProfileInput = z.infer<typeof CreateStaffProfileSchema>;

export const StaffApprovalStatusSchema = z.enum(["PENDING", "APPROVED", "REJECTED"]);

export const ReviewStaffProfileSchema = z.object({
  approvalStatus: StaffApprovalStatusSchema,
  reviewNote: z.string().max(2000).optional(),
});

export type ReviewStaffProfileInput = z.infer<typeof ReviewStaffProfileSchema>;

// ─── Auth ─────────────────────────────────────────────────────────────────────

export const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
});

export type LoginInput = z.infer<typeof LoginSchema>;
