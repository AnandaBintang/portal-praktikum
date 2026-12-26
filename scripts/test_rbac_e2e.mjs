import assert from 'node:assert';

async function run() {
  console.log("Starting RBAC and Scoped Assignment E2E Tests...");

  // 1. Test Login with each role
  const accounts = [
    { username: 'admin', password: process.env.UI_PASSWORD, expectedRole: 'admin', expectedClasses: ['*'] },
    { username: 'asprak.if', password: process.env.UI_PASSWORD, expectedRole: 'asprak', expectedClasses: ['IF-50-REG-04'] },
    { username: 'asprak.bd', password: process.env.UI_PASSWORD, expectedRole: 'asprak', expectedClasses: ['05-01', '05-02', '05-05'] },
    { username: 'dosen.koordinator', password: process.env.UI_PASSWORD, expectedRole: 'dosen', expectedClasses: ['*'] },
  ];

  for (const acc of accounts) {
    const res = await fetch('http://127.0.0.1:5230/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: acc.username, password: acc.password }),
    });
    const data = await res.json();
    assert.strictEqual(res.status, 200, `Login failed for ${acc.username}`);
    assert.strictEqual(data.success, true);
    assert.strictEqual(data.user.role, acc.expectedRole);
    assert.deepStrictEqual(data.user.assignedClasses, acc.expectedClasses);
    console.log(`[PASS] Login authenticated for ${acc.username} (${data.user.role})`);
  }

  // 2. Test Invalid Credentials
  const failRes = await fetch('http://127.0.0.1:5230/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'asprak.if', password: 'wrongpassword' }),
  });
  assert.strictEqual(failRes.status, 401);
  console.log("[PASS] Rejected invalid login credentials");

  // 3. Test Assignment Scoping: Informatika student fetches assignments
  const ifRes = await fetch('http://127.0.0.1:5230/api/assignments?prodi=informatika&class=IF-50-REG-04');
  const ifData = await ifRes.json();
  assert.strictEqual(ifData.success, true);
  assert.ok(ifData.data.length >= 1, "Informatika should have at least week-01 assignment");
  assert.strictEqual(ifData.data[0].id, "week-01");
  console.log(`[PASS] Informatika received ${ifData.data.length} scoped assignments`);

  // 4. Test Assignment Scoping: Bisnis Digital student with class 05-01
  const bdRes = await fetch('http://127.0.0.1:5230/api/assignments?prodi=bisnis-digital&class=05-01');
  const bdData = await bdRes.json();
  assert.strictEqual(bdData.success, true);
  // week-01 is for IF-50-REG-04, so BD should not see week-01
  assert.ok(!bdData.data.some(a => a.id === "week-01"), "BD student should NOT see week-01 which is for IF");
  console.log(`[PASS] Bisnis Digital isolated correctly from Informatika assignments (found ${bdData.data.length})`);

  console.log("All E2E API tests completed successfully!");
}

run().catch((err) => {
  console.error("Test failed:", err);
  process.exit(1);
});
