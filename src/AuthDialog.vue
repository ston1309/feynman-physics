<script setup>
import { onMounted, ref } from 'vue'
import { Atom, X } from 'lucide-vue-next'
import { api } from './api'

const emit = defineEmits(['close', 'authenticated'])
const dialog = ref()
const register = ref(false)
const busy = ref(false)
const error = ref('')
const form = ref({ username: '', name: '', password: '' })
onMounted(() => dialog.value.showModal())
async function submit() {
  busy.value = true
  error.value = ''
  try {
    const result = await api(register.value ? '/auth/register' : '/auth/login', { method: 'POST', body: form.value })
    emit('authenticated', result.user)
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
    <form class="dialog-content form" @submit.prevent="submit">
      <div><h2>{{ register ? '创建学生账号' : '登录费曼物理' }}</h2><p class="muted">登录后可以提交讲解、回听录音和查看评阅。</p></div>
      <label>账号<input v-model.trim="form.username" required maxlength="24" autocomplete="username" autocapitalize="none" placeholder="输入账号" /></label>
      <label v-if="register">昵称<input v-model.trim="form.name" required maxlength="24" autocomplete="nickname" placeholder="管理员评阅时会看到" /></label>
      <label>密码<input v-model="form.password" required type="password" minlength="8" maxlength="128" :autocomplete="register ? 'new-password' : 'current-password'" placeholder="至少 8 位" /></label>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <button class="button primary" :disabled="busy">{{ busy ? '正在提交…' : register ? '注册并登录' : '登录' }}</button>
      <button class="text-button" type="button" @click="register = !register; error = ''">{{ register ? '已有账号，返回登录' : '没有账号？注册学生账号' }}</button>
    </form>
  </dialog>
</template>
