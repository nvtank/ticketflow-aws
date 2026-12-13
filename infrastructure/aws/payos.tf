variable "payos_enabled" {
  description = "Enable real checkout only after provisioning the secure channel parameters."
  type        = bool
  default     = false
}

locals {
  payos_parameters = var.payos_enabled ? {
    for key in ["PAYOS_CLIENT_ID", "PAYOS_API_KEY", "PAYOS_CHECKSUM_KEY"] :
    key => "arn:aws:ssm:ap-southeast-1:${var.account}:parameter/tixflow72/${key}"
  } : {}
}
