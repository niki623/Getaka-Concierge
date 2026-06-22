import type { BusinessConfiguration } from "./schema";

const commonFields = [
  {
    key: "customer_or_organization",
    label: "Customer or organization",
    type: "text" as const,
    sensitive: true
  },
  {
    key: "contact_details",
    label: "Contact details",
    type: "text" as const,
    sensitive: true
  },
  {
    key: "request_type",
    label: "Request type",
    type: "text" as const,
    sensitive: false
  },
  {
    key: "site_or_location",
    label: "Site or location",
    type: "text" as const,
    sensitive: true
  },
  {
    key: "current_stage",
    label: "Current stage",
    type: "text" as const,
    sensitive: false
  },
  {
    key: "needs_or_issue_description",
    label: "Needs or issue description",
    type: "text" as const,
    sensitive: false
  },
  {
    key: "timeline_or_urgency",
    label: "Timeline or urgency",
    type: "text" as const,
    sensitive: false
  },
  {
    key: "available_documents_or_media",
    label: "Available documents or media",
    type: "attachment_reference" as const,
    sensitive: true
  },
  {
    key: "stakeholders_involved",
    label: "Stakeholders involved",
    type: "text" as const,
    sensitive: true
  },
  {
    key: "preferred_follow_up_channel",
    label: "Preferred follow-up channel",
    type: "text" as const,
    sensitive: true
  }
];

const defaultHoldReasons = [
  {
    key: "missing_required_fields",
    label: "Missing required fields",
    description: "Required information is missing before qualified follow-up."
  },
  {
    key: "low_confidence",
    label: "Low confidence",
    description: "Classification or routing confidence is below the configured threshold."
  },
  {
    key: "urgent_or_sensitive",
    label: "Urgent or sensitive",
    description: "The message suggests urgency, sensitivity, or elevated accountability."
  },
  {
    key: "technical_or_commercial_review",
    label: "Technical or commercial review",
    description: "The request needs human judgment before technical or commercial guidance."
  },
  {
    key: "commitment_requested",
    label: "Commitment requested",
    description: "The customer asks for a quote, timing, procurement, compliance, or resolution commitment."
  },
  {
    key: "unsupported_category",
    label: "Unsupported category",
    description: "The inquiry does not fit configured categories."
  },
  {
    key: "no_route_match",
    label: "No route match",
    description: "No configured route target matches the available inquiry data."
  },
  {
    key: "route_target_missing",
    label: "Route target missing",
    description: "The deterministic policy could not resolve a configured route target."
  },
  {
    key: "duplicate_suspected",
    label: "Duplicate suspected",
    description: "The inquiry may duplicate an existing message and needs review."
  },
  {
    key: "configuration_error",
    label: "Configuration error",
    description: "Configuration data is missing or invalid for this decision."
  }
];

export const genericOperationsDemoConfig: BusinessConfiguration = {
  businessConfigKey: "generic-operations-demo",
  businessConfigVersion: "1.0.0",
  displayName: "Generic Operations Demo",
  segment: "generic-service-sales-project",
  status: "active",
  isActive: true,
  isDefault: true,
  categories: [
    {
      key: "sales_product_inquiry",
      label: "Sales or product inquiry",
      description: "Customer asks about pricing, availability, service fit, product fit, or commercial details."
    },
    {
      key: "appointment_booking_inquiry",
      label: "Appointment or booking inquiry",
      description: "Customer asks about scheduling, availability, rescheduling, or visit coordination."
    },
    {
      key: "service_job_request",
      label: "Service or job request",
      description: "Customer asks for field work, repair, maintenance, inspection, installation, or service delivery."
    },
    {
      key: "project_inquiry",
      label: "Project inquiry",
      description: "Customer asks about scoped work, setup, renovation, implementation, or multi-step engagement."
    },
    {
      key: "support_existing_customer",
      label: "Support or existing-customer inquiry",
      description: "Customer asks about a previous job, service, warranty, issue, follow-up, or after-sales support."
    },
    {
      key: "general_inquiry",
      label: "General inquiry",
      description: "Customer asks a broad or administrative question that does not yet fit another category."
    },
    {
      key: "human_escalation",
      label: "Human escalation",
      description: "Inquiry is unclear, risky, sensitive, urgent, technical, commercial, or commitment-related."
    }
  ],
  fieldDefinitions: commonFields,
  requiredFieldRules: [
    {
      categoryKey: "sales_product_inquiry",
      fieldKeys: [
        "customer_or_organization",
        "contact_details",
        "request_type",
        "timeline_or_urgency",
        "preferred_follow_up_channel"
      ]
    },
    {
      categoryKey: "appointment_booking_inquiry",
      fieldKeys: [
        "customer_or_organization",
        "contact_details",
        "request_type",
        "timeline_or_urgency",
        "preferred_follow_up_channel"
      ]
    },
    {
      categoryKey: "service_job_request",
      fieldKeys: [
        "customer_or_organization",
        "contact_details",
        "site_or_location",
        "needs_or_issue_description",
        "timeline_or_urgency",
        "preferred_follow_up_channel"
      ]
    },
    {
      categoryKey: "project_inquiry",
      fieldKeys: [
        "customer_or_organization",
        "contact_details",
        "site_or_location",
        "current_stage",
        "needs_or_issue_description",
        "timeline_or_urgency",
        "available_documents_or_media",
        "stakeholders_involved",
        "preferred_follow_up_channel"
      ]
    },
    {
      categoryKey: "support_existing_customer",
      fieldKeys: [
        "customer_or_organization",
        "contact_details",
        "request_type",
        "needs_or_issue_description",
        "preferred_follow_up_channel"
      ]
    },
    {
      categoryKey: "general_inquiry",
      fieldKeys: ["customer_or_organization", "contact_details", "preferred_follow_up_channel"]
    },
    {
      categoryKey: "human_escalation",
      fieldKeys: ["customer_or_organization", "contact_details", "needs_or_issue_description"]
    }
  ],
  routeTargets: [
    { key: "sales_intake", label: "Sales intake workflow", kind: "workflow" },
    { key: "scheduling_front_desk", label: "Scheduling or front-desk workflow", kind: "workflow" },
    { key: "service_operations", label: "Service operations workflow", kind: "workflow" },
    { key: "project_account_intake", label: "Project or account intake workflow", kind: "workflow" },
    { key: "support_operations", label: "Support operations workflow", kind: "workflow" },
    { key: "general_intake", label: "General intake workflow", kind: "queue" },
    { key: "staff_review", label: "Staff review workflow", kind: "queue" }
  ],
  routingRules: [
    {
      categoryKey: "sales_product_inquiry",
      routeTargetKey: "sales_intake",
      requiresAllRequiredFields: true
    },
    {
      categoryKey: "appointment_booking_inquiry",
      routeTargetKey: "scheduling_front_desk",
      requiresAllRequiredFields: true
    },
    {
      categoryKey: "service_job_request",
      routeTargetKey: "service_operations",
      requiresAllRequiredFields: true
    },
    {
      categoryKey: "project_inquiry",
      routeTargetKey: "project_account_intake",
      requiresAllRequiredFields: true
    },
    {
      categoryKey: "support_existing_customer",
      routeTargetKey: "support_operations",
      requiresAllRequiredFields: true
    },
    {
      categoryKey: "general_inquiry",
      routeTargetKey: "general_intake",
      requiresAllRequiredFields: true
    },
    {
      categoryKey: "human_escalation",
      routeTargetKey: "staff_review",
      requiresAllRequiredFields: false
    }
  ],
  holdReasons: defaultHoldReasons,
  escalationRules: [
    {
      key: "low_confidence_review",
      label: "Low confidence review",
      holdReasonKey: "low_confidence",
      triggers: ["classification confidence below threshold", "routing confidence below threshold"]
    },
    {
      key: "commitment_review",
      label: "Commitment review",
      holdReasonKey: "commitment_requested",
      triggers: ["quotation requested", "installation date requested", "technical decision requested"]
    },
    {
      key: "missing_information_review",
      label: "Missing information review",
      holdReasonKey: "missing_required_fields",
      triggers: ["required field missing", "follow-up readiness incomplete"]
    }
  ],
  confidencePolicy: {
    autoRouteMinConfidence: 0.85,
    staffReviewBelowConfidence: 0.7,
    humanEscalationBelowConfidence: 0.5
  },
  approvedResponseGuidance: [
    {
      key: "ask_missing_details",
      label: "Ask for missing details",
      guidance: "Ask plainly for missing details before promising a quote, schedule, technical answer, or service resolution.",
      prohibitedCommitments: ["quote", "installation date", "technical advice", "procurement", "service resolution"]
    },
    {
      key: "internal_next_step",
      label: "Internal next step",
      guidance: "Use internal next-step notes to route work to the configured workflow without implying customer approval.",
      prohibitedCommitments: ["customer-facing promise", "price guarantee", "availability guarantee"]
    }
  ]
};

export const homeServicesDemoConfig: BusinessConfiguration = {
  businessConfigKey: "home-services-demo",
  businessConfigVersion: "1.0.0",
  displayName: "Home Services Demo",
  segment: "home-field-services",
  status: "active",
  isActive: true,
  isDefault: false,
  categories: [
    {
      key: "repair_request",
      label: "Repair request",
      description: "Customer asks for diagnosis, repair, troubleshooting, or urgent service."
    },
    {
      key: "maintenance_booking",
      label: "Maintenance booking",
      description: "Customer asks to schedule preventive maintenance or routine service."
    },
    {
      key: "installation_estimate",
      label: "Installation estimate",
      description: "Customer asks about installing, replacing, or upgrading home equipment."
    },
    {
      key: "warranty_follow_up",
      label: "Warranty or follow-up",
      description: "Existing customer asks about previous work, warranty, or follow-up service."
    },
    {
      key: "general_inquiry",
      label: "General inquiry",
      description: "Customer asks a broad question without enough detail for routing."
    },
    {
      key: "human_escalation",
      label: "Human escalation",
      description: "Inquiry requires staff judgment before follow-up."
    }
  ],
  fieldDefinitions: [
    ...commonFields,
    {
      key: "property_type",
      label: "Property type",
      type: "text" as const,
      sensitive: false
    },
    {
      key: "equipment_or_area",
      label: "Equipment or area",
      type: "text" as const,
      sensitive: false
    }
  ],
  requiredFieldRules: [
    {
      categoryKey: "repair_request",
      fieldKeys: [
        "customer_or_organization",
        "contact_details",
        "site_or_location",
        "equipment_or_area",
        "needs_or_issue_description",
        "timeline_or_urgency",
        "preferred_follow_up_channel"
      ]
    },
    {
      categoryKey: "maintenance_booking",
      fieldKeys: [
        "customer_or_organization",
        "contact_details",
        "site_or_location",
        "property_type",
        "timeline_or_urgency",
        "preferred_follow_up_channel"
      ]
    },
    {
      categoryKey: "installation_estimate",
      fieldKeys: [
        "customer_or_organization",
        "contact_details",
        "site_or_location",
        "equipment_or_area",
        "available_documents_or_media",
        "preferred_follow_up_channel"
      ]
    },
    {
      categoryKey: "warranty_follow_up",
      fieldKeys: [
        "customer_or_organization",
        "contact_details",
        "request_type",
        "needs_or_issue_description",
        "preferred_follow_up_channel"
      ]
    },
    {
      categoryKey: "general_inquiry",
      fieldKeys: ["customer_or_organization", "contact_details", "preferred_follow_up_channel"]
    },
    {
      categoryKey: "human_escalation",
      fieldKeys: ["customer_or_organization", "contact_details", "needs_or_issue_description"]
    }
  ],
  routeTargets: [
    { key: "dispatch_queue", label: "Dispatch queue", kind: "queue" },
    { key: "maintenance_scheduling", label: "Maintenance scheduling", kind: "workflow" },
    { key: "estimates_workflow", label: "Estimates workflow", kind: "workflow" },
    { key: "customer_care", label: "Customer care", kind: "workflow" },
    { key: "general_intake", label: "General intake", kind: "queue" },
    { key: "staff_review", label: "Staff review", kind: "queue" }
  ],
  routingRules: [
    {
      categoryKey: "repair_request",
      routeTargetKey: "dispatch_queue",
      requiresAllRequiredFields: true
    },
    {
      categoryKey: "maintenance_booking",
      routeTargetKey: "maintenance_scheduling",
      requiresAllRequiredFields: true
    },
    {
      categoryKey: "installation_estimate",
      routeTargetKey: "estimates_workflow",
      requiresAllRequiredFields: true
    },
    {
      categoryKey: "warranty_follow_up",
      routeTargetKey: "customer_care",
      requiresAllRequiredFields: true
    },
    {
      categoryKey: "general_inquiry",
      routeTargetKey: "general_intake",
      requiresAllRequiredFields: true
    },
    {
      categoryKey: "human_escalation",
      routeTargetKey: "staff_review",
      requiresAllRequiredFields: false
    }
  ],
  holdReasons: defaultHoldReasons,
  escalationRules: [
    {
      key: "urgent_service_review",
      label: "Urgent service review",
      holdReasonKey: "urgent_or_sensitive",
      triggers: ["same-day emergency", "safety concern", "customer distress"]
    },
    {
      key: "estimate_commitment_review",
      label: "Estimate commitment review",
      holdReasonKey: "commitment_requested",
      triggers: ["price commitment requested", "availability commitment requested"]
    }
  ],
  confidencePolicy: {
    autoRouteMinConfidence: 0.85,
    staffReviewBelowConfidence: 0.7,
    humanEscalationBelowConfidence: 0.5
  },
  approvedResponseGuidance: [
    {
      key: "ask_service_context",
      label: "Ask for service context",
      guidance: "Ask for location, equipment or area, issue details, urgency, and preferred follow-up channel before confirming service action.",
      prohibitedCommitments: ["price guarantee", "technician availability", "same-day repair", "diagnosis"]
    },
    {
      key: "route_for_staff_review",
      label: "Route for staff review",
      guidance: "Route urgent, unclear, or commitment-related home-service inquiries to staff review before customer follow-up.",
      prohibitedCommitments: ["repair outcome", "warranty decision", "arrival time promise"]
    }
  ]
};

export const SEEDED_BUSINESS_CONFIGURATIONS = [
  genericOperationsDemoConfig,
  homeServicesDemoConfig
] satisfies BusinessConfiguration[];
