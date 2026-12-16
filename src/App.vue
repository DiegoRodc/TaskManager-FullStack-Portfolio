<template>
  <v-app>
    <link
      href="https://fonts.googleapis.com/css?family=Roboto:300,400,500,700|Material+Icons"
      rel="stylesheet"
      type="text/css"
    />

    <AppBar :user="user" @logged-out="onLoggedOut" />

    <v-main>
      <router-view :user="user"></router-view>
    </v-main>
  </v-app>
</template>

<script>
import AppBar from '@/components/AppBar.vue'
import { apiUrl } from '@/config'

export default {
  name: 'App',
  components: { AppBar },
  data: () => ({
    user: {}
  }),
  watch: {
    // Refresh the signed-in user whenever the page changes, so the app bar
    // updates right after signing in (demo or Google) or out.
    $route () {
      this.getUser()
    }
  },
  methods: {
    async getUser () {
      try {
        const res = await fetch(apiUrl('/api/v1/user'), { credentials: 'include' })
        this.user = res.ok ? await res.json() : {}
      } catch {
        this.user = {}
      }
    },
    onLoggedOut () {
      this.user = {}
      this.$router.replace('/login')
    }
  },
  mounted () {
    this.getUser()
  }
}
</script>
