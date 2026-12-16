<script>
  import { page } from '$app/stores';
</script>

<svelte:head>
  <title>{$page.status} · เกิดข้อผิดพลาด</title>
</svelte:head>

<main class="error-shell">
  <section class="error-card">
    <div class="error-code">{$page.status}</div>
    <h1>{$page.status >= 500 ? 'เกิดข้อผิดพลาดในระบบ' : $page.status === 403 ? 'ไม่มีสิทธิ์เข้าใช้งาน' : 'ไม่พบหน้าที่ต้องการ'}</h1>
    <p>{$page.error?.message || 'ไม่สามารถดำเนินการได้ในขณะนี้ กรุณาลองใหม่อีกครั้ง'}</p>
    <div class="error-actions">
      <a class="btn-brand" href="/dashboard">กลับหน้าหลัก</a>
      <button class="btn-ghost" type="button" onclick={() => window.location.reload()}>ลองอีกครั้ง</button>
    </div>
  </section>
</main>

<style>
  .error-shell {
    min-height: 60vh;
    display: grid;
    place-items: center;
    padding: 24px 16px;
  }

  .error-card {
    width: 100%;
    max-width: 420px;
    padding: 28px 24px;
    border-radius: 16px;
    background: var(--card, #fff);
    border: 1px solid var(--line, #e4e1ef);
    text-align: center;
  }

  .error-code {
    font-size: 40px;
    font-weight: 700;
    line-height: 1;
    color: var(--brand-strong, #5b3fc2);
    margin-bottom: 10px;
  }

  .error-card h1 {
    margin: 0 0 8px;
    font-size: 20px;
  }

  .error-card p {
    margin: 0 0 20px;
    color: var(--muted, #626072);
    font-size: 14px;
  }

  .error-actions {
    display: flex;
    gap: 10px;
    justify-content: center;
    flex-wrap: wrap;
  }

  .error-actions a,
  .error-actions button {
    width: auto;
    text-decoration: none;
  }
</style>
