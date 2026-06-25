Metering inbound adapter seam.

Architecture contract for coder implementation:
- Vendor webhook controller must accept a typed DTO (`VendorWebhookDto`) instead of `unknown`.
- DTO validation is explicit at this ingress edge through class-validator decorators.
- Controller maps validated DTO to the inbound port contract and does not embed vendor translation logic.
