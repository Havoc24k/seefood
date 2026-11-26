output "api_url" {
  value       = aws_apigatewayv2_api.api.api_endpoint
  description = "Base URL for SEEFOOD_API_URL (extension build)."
}
