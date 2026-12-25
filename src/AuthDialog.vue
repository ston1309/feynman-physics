<script setup>
import { onMounted, ref } from 'vue'
import { Atom, X } from 'lucide-vue-next'
import { api } from './api'

const emit = defineEmits(['close', 'authenticated'])
const dialog = ref()
const register = ref(false)
const busy = ref(false)
const error = ref('')
const pending = ref(false)
const form = ref({ username: '', name: '', wechat: '', password: '' })
onMounted(() => dialog.value.showModal())
async function submit() {
  busy.value = true
  error.value = ''
  try {
    const { username, password } = form.value
    const body = register.value ? form.value : { username, password }
    const result = await api(register.value ? '/auth/register' : '/auth/login', { method: 'POST', body })
    if (register.value) {
      pending.value = true
      form.value.password = ''
    } else {
      emit('authenticated', result.user)
    }
  } catch (err) { error.value = err.message }
  finally { busy.value = false }
}
</script>

<template>
  <dialog ref="dialog" class="dialog auth-dialog" @cancel.prevent="$emit('close')">
    <header class="dialog-header">
      <span class="brand-icon"><Atom :size="22" /></span>
      <button class="icon-button" type="button" aria-label="关闭" @click="$emit('close')"><X :size="22" /></button>
    </header>
    <div v-if="pending" class="dialog-content form" role="status">
      <h2>等待管理员审核</h2>
      <p>注册申请已提交。审核通过后，请用账号 {{ form.username }} 登录。</p>
      <button class="button primary" type="button" @click="$emit('close')">知道了</button>
    </div>
    <form v-else class="dialog-content form" @submit.prevent="submit">
      <div><h2>{{ register ? '创建学生账号' : '登录费曼物理' }}</h2><p class="muted">{{ register ? '管理员审核通过后才能登录。' : '登录后可以提交讲解、回听录音和查看评阅。' }}</p></div>
      <label>账号<input v-model.trim="form.username" required maxlength="24" autocomplete="username" autocapitalize="none" placeholder="输入账号" /></label>
      <label v-if="register">昵称<input v-model.trim="form.name" required maxlength="24" autocomplete="nickname" placeholder="管理员评阅时会看到" /></label>
      <label v-if="register">微信号
        <input v-model.trim="form.wechat" maxlength="64" autocomplete="off" autocapitalize="none"
          spellcheck="false" placeholder="选填，仅管理员可见" />
      </label>
      <label>密码<input v-model="form.password" required type="password" minlength="8" maxlength="128" :autocomplete="register ? 'new-password' : 'current-password'" placeholder="至少 8 位" /></label>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <button class="button primary" :disabled="busy">{{ busy ? '正在提交…' : register ? '提交注册申请' : '登录' }}</button>
      <button class="text-button" type="button" :disabled="busy" @click="register = !register; error = ''">{{ register ? '已有账号，返回登录' : '没有账号？注册学生账号' }}</button>
    </form>
  </dialog>
</template>
