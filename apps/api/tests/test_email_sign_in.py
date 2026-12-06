"""Sign in with email against local Supabase Auth (ADR 0007), then call ``GET /me``.

These drive Supabase Auth over HTTP the way the web app's supabase-js client does, read the
email from the local stack's Mailpit, and check the resulting token works on the API.
"""

from collections.abc import AsyncGenerator
from uuid import uuid4

import pytest
from httpx import AsyncClient

from tests.harness import AuthError, Harness, LocalSupabase

WEB_APP_SIGN_IN_URL = "http://127.0.0.1:3000/sign-in"


@pytest.fixture
async def new_email(harness: Harness) -> AsyncGenerator[str]:
    email = f"visitor-{uuid4().hex[:12]}@test.medisynth.local"
    yield email
    await harness.delete_user_by_email(email)


async def test_a_visitor_signs_in_with_the_emailed_code(
    client: AsyncClient, harness: Harness, local_supabase: LocalSupabase, new_email: str
) -> None:
    await harness.auth.request_email_sign_in(new_email, redirect_to=WEB_APP_SIGN_IN_URL)
    email = await harness.mailbox.latest(new_email)

    session = await harness.auth.verify_code(new_email, email.code)

    me = await client.get("/me", headers={"Authorization": f"Bearer {session.access_token}"})
    assert me.status_code == 200
    assert me.json()["email"] == new_email


async def test_a_wrong_code_does_not_sign_in(harness: Harness, new_email: str) -> None:
    await harness.auth.request_email_sign_in(new_email, redirect_to=WEB_APP_SIGN_IN_URL)
    email = await harness.mailbox.latest(new_email)
    wrong = "000000" if email.code != "000000" else "111111"

    with pytest.raises(AuthError):
        await harness.auth.verify_code(new_email, wrong)


async def test_a_visitor_signs_in_with_the_magic_link(
    client: AsyncClient, harness: Harness, local_supabase: LocalSupabase, new_email: str
) -> None:
    pkce = await harness.auth.request_email_sign_in(new_email, redirect_to=WEB_APP_SIGN_IN_URL)
    email = await harness.mailbox.latest(new_email)

    # Opening the link lands the browser back on the web app with a one-time auth code,
    # which supabase-js exchanges (with the verifier it kept) for a session.
    landing = await harness.auth.open_link(email.link)
    assert landing.startswith(f"{WEB_APP_SIGN_IN_URL}?code=")
    session = await harness.auth.exchange_code(landing.split("code=", 1)[1], pkce)

    me = await client.get("/me", headers={"Authorization": f"Bearer {session.access_token}"})
    assert me.status_code == 200
    assert me.json()["email"] == new_email
