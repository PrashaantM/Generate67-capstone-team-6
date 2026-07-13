"""
Schemas for instructor account activation.
"""

from pydantic import BaseModel, EmailStr, Field


class AccountActivationConfirmRequest(BaseModel):
    email: EmailStr
    otp_code: str = Field(min_length=6, max_length=6)
    new_password: str = Field(min_length=8)


class AccountActivationConfirmResponse(BaseModel):
    message: str
