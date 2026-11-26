variable "region" {
  type    = string
  default = "eu-central-1"
}

variable "alert_email" {
  type        = string
  description = "Where AWS Budgets sends cost alerts."
}

variable "monthly_budget_usd" {
  type        = number
  default     = 10
  description = "Monthly spend (whole AWS account) that triggers the cost alerts."
}

variable "max_concurrency" {
  type        = number
  default     = -1
  description = "Reserved Lambda concurrency (-1 = unreserved). Set e.g. 10 to cap cost once your account has headroom; new accounts often cannot reserve any."
}
