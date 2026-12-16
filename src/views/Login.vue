<template>
  <div id="login">
    <h1>Welcome to your Task Manager!</h1>
    <p class="subtitle">
      Organize, track, and complete your daily tasks from any device.
    </p>

    <v-alert v-if="!apiConfigured" type="error" variant="tonal" max-width="560">
      The backend API is not configured. Copy .env.example to .env and set
      VUE_APP_API_ORIGIN before running or building the application.
    </v-alert>

    <template v-else>
      <div v-if="waking" class="waking">
        <v-progress-circular indeterminate color="primary" />
        <p>
          Waking up the server… This free-tier server sleeps when idle and can
          take up to a minute to start.
        </p>
      </div>

      <div v-else class="actions">
        <v-btn
          v-if="methods.demo"
          color="success"
          size="large"
          :loading="startingDemo"
          @click="startDemo"
        >
          <v-icon start>mdi-play-circle</v-icon>
          Try the demo
        </v-btn>

        <v-btn
          v-if="methods.google"
          :href="googleLoginUrl"
          color="primary"
          size="large"
          variant="outlined"
        >
          <v-icon start>mdi-google</v-icon>
          Log In with Google
        </v-btn>

        <p v-if="methods.demo" class="hint">
          The demo creates a private, temporary account with sample tasks.
          No sign-in needed; it's deleted automatically after 24 hours.
        </p>
      </div>

      <v-alert v-if="errorMessage" type="error" variant="tonal" max-width="560">
        {{ errorMessage }}
      </v-alert>
    </template>
  </div>
</template>

<script>
import { API_ORIGIN, apiUrl } from '@/config'

export default {
  name: 'Login',
  data: () => ({
    waking: false,
    methods: { google: false, demo: false },
    startingDemo: false,
    errorMessage: ''
  }),
  computed: {
    apiConfigured () {
      return Boolean(API_ORIGIN)
    },
    googleLoginUrl () {
      const returnTo = encodeURIComponent(window.location.origin)
      return `${apiUrl('/api/v1/auth/google')}?returnTo=${returnTo}`
    }
  },
  mounted () {
    if (this.apiConfigured) this.loadMethods()
  },
  methods: {
    /**
     * Ask the API which sign-in methods it offers. If it takes more than a
     * moment, the server is probably waking from sleep, so say so and retry.
     */
    async loadMethods () {
      const slowTimer = setTimeout(() => { this.waking = true }, 1500)
      const deadline = Date.now() + 90 * 1000

      while (Date.now() < deadline) {
        try {
          const res = await fetch(apiUrl('/api/v1/auth/methods'), { credentials: 'include' })
          if (res.ok) {
            this.methods = await res.json()
            clearTimeout(slowTimer)
            this.waking = false
            return
          }
        } catch {
          // Server still starting; try again shortly.
        }
        this.waking = true
        await new Promise((resolve) => setTimeout(resolve, 3000))
      }

      clearTimeout(slowTimer)
      this.waking = false
      this.errorMessage = 'The server is not responding. Please try again in a few minutes.'
    },

    async startDemo () {
      this.startingDemo = true
      this.errorMessage = ''
      try {
        const res = await fetch(apiUrl('/api/v1/auth/demo'), {
          method: 'POST',
          credentials: 'include'
        })
        if (res.status === 429) {
          throw new Error('Too many demo sessions from your network. Please try again later.')
        }
        if (!res.ok) throw new Error(`Could not start the demo (HTTP ${res.status}).`)

        this.$router.push('/')
      } catch (error) {
        this.errorMessage = error.message
      } finally {
        this.startingDemo = false
      }
    }
  }
}
</script>

<style scoped>
#login {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 60vh;
  gap: 1.5rem;
  padding: 2rem;
  text-align: center;
}

.subtitle {
  max-width: 480px;
  color: rgba(0, 0, 0, 0.65);
}

.actions {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1rem;
}

.hint {
  max-width: 420px;
  font-size: 0.9rem;
  color: rgba(0, 0, 0, 0.6);
}

.waking {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1rem;
  max-width: 420px;
}
</style>
